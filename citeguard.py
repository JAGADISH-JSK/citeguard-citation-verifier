import math
import os
import unicodedata
import re
from collections import Counter
from dataclasses import dataclass
from functools import lru_cache
from io import BytesIO

from pypdf import PdfReader
from pypdf.errors import PyPdfError


EMBEDDING_MODEL = "sentence-transformers/all-MiniLM-L12-v2"
NLI_MODEL = "cross-encoder/nli-deberta-v3-large"
RERANKER = "cross-encoder/ms-marco-MiniLM-L-6-v2"
EVIDENCE_THRESHOLD = 0.80


@dataclass(frozen=True)
class Passage:
    page: int
    text: str


def tokenize(text):
    return re.findall(r"\w+", text.casefold())


def extract_passages(pdf):
    try:
        reader = PdfReader(BytesIO(pdf))
        if reader.is_encrypted and not reader.decrypt(""):
            raise ValueError("Upload an unlocked PDF.")
        passages = []
        for page_number, page in enumerate(reader.pages, start=1):
            text = unicodedata.normalize("NFKC", page.extract_text() or "")
            words = re.sub(r"(?<=\w)-\n(?=[a-z])", "", text).split()
            for start in range(0, len(words), 80):
                passages.append(Passage(page_number, " ".join(words[start:start + 110])))
                if start + 110 >= len(words):
                    break
    except PyPdfError as error:
        raise ValueError("The PDF could not be read.") from error
    if not passages:
        raise ValueError("The PDF has no extractable text. Upload a text-based PDF.")
    return passages


class PaperIndex:
    def __init__(self, passages):
        self.passages = passages
        self.counts = [Counter(tokenize(passage.text)) for passage in passages]
        self.lengths = [sum(count.values()) for count in self.counts]
        self.mean_length = max(1, sum(self.lengths) / len(passages))
        document_frequency = Counter(word for count in self.counts for word in count)
        self.idf = {
            word: math.log1p((len(passages) - frequency + 0.5) / (frequency + 0.5))
            for word, frequency in document_frequency.items()
        }
        self.embeddings = embed([passage.text for passage in passages])
        self.checks = {}

    def retrieve(self, claim, limit=12):
        terms = set(tokenize(claim))
        scores = []
        for counts, length in zip(self.counts, self.lengths):
            normalization = 1.5 * (0.25 + 0.75 * length / self.mean_length)
            score = sum(
                self.idf[word] * (2.5 * counts[word]) / (counts[word] + normalization)
                for word in terms.intersection(counts)
            )
            scores.append(score)
        lexical = sorted(
            (index for index, score in enumerate(scores) if score > 0),
            key=scores.__getitem__, reverse=True,
        )
        similarities = (self.embeddings @ embed([claim])[0]).tolist()
        semantic = sorted(range(len(similarities)), key=similarities.__getitem__, reverse=True)
        fused = Counter()
        for ranking in (lexical[:20], semantic[:20]):
            for rank, index in enumerate(ranking, start=1):
                fused[index] += 1 / (60 + rank)
        candidates = [index for index, _ in fused.most_common(limit)]
        passages = [self.passages[index] for index in candidates]
        ranks = rerank(claim, passages)
        return [(passages[i], similarities[candidates[i]]) for i in ranks[:3]]


def rerank(claim, passages):
    import torch

    tokenizer, model = load_model(RERANKER, classification=True)
    inputs = tokenizer([claim] * len(passages), [p.text for p in passages],
                       padding=True, truncation=True, max_length=512, return_tensors="pt")
    with torch.inference_mode():
        scores = model(**inputs).logits.flatten()
    return scores.argsort(descending=True).tolist()


@lru_cache(maxsize=3)
def load_model(model_name, classification=False):
    import torch
    from transformers import AutoModel, AutoModelForSequenceClassification, AutoTokenizer

    if not os.environ.get("OMP_NUM_THREADS"):
        torch.set_num_threads(min(4, os.cpu_count() or 1))

    model_class = AutoModelForSequenceClassification if classification else AutoModel
    try:
        tokenizer = AutoTokenizer.from_pretrained(model_name, local_files_only=True)
        model = model_class.from_pretrained(model_name, local_files_only=True)
    except OSError:
        tokenizer = AutoTokenizer.from_pretrained(model_name)
        model = model_class.from_pretrained(model_name)
    return tokenizer, model.eval()


def embed(texts):
    import torch

    tokenizer, model = load_model(EMBEDDING_MODEL)
    batches = []
    with torch.inference_mode():
        for offset in range(0, len(texts), 16):
            batch = tokenizer(
                texts[offset:offset + 16], padding=True, truncation=True,
                max_length=256, return_tensors="pt",
            )
            hidden = model(**batch).last_hidden_state
            mask = batch["attention_mask"].unsqueeze(-1)
            pooled = (hidden * mask).sum(1) / mask.sum(1).clamp_min(1)
            batches.append(torch.nn.functional.normalize(pooled, dim=1))
    return torch.cat(batches)


@lru_cache(maxsize=4)
def cached_paper(pdf):
    return PaperIndex(extract_passages(pdf))


def classify(claim, passages):
    import torch

    tokenizer, model = load_model(NLI_MODEL, classification=True)
    inputs = tokenizer(
        [passage.text for passage in passages], [claim] * len(passages),
        padding=True, truncation=True, max_length=512, return_tensors="pt",
    )
    with torch.inference_mode():
        probabilities = model(**inputs).logits.softmax(dim=1).tolist()
    labels = {"entailment": "Supported", "contradiction": "Contradicted", "neutral": "Neutral"}
    evidence = []
    for passage, scores in zip(passages, probabilities):
        index = max(range(len(scores)), key=scores.__getitem__)
        evidence.append({
            "passage": passage,
            "label": labels[model.config.id2label[index].casefold()],
            "score": scores[index],
        })
    return evidence


def check_claim(claim, paper):
    if claim in paper.checks:
        return paper.checks[claim]
    ranked = paper.retrieve(claim)
    evidence = classify(claim, [p for p, _ in ranked])
    for rank, (item, (_, similarity)) in enumerate(zip(evidence, ranked), 1):
        item.update(rank=rank, similarity=similarity, passages=len(paper.passages),
                    candidates=min(12, len(paper.passages)))
    if len(paper.checks) >= 64:
        paper.checks.pop(next(iter(paper.checks)))
    paper.checks[claim] = evidence
    return evidence


def verify(claim, pdf):
    paper = cached_paper(pdf)
    evidence = check_claim(claim, paper).copy()
    decisive = {
        item["label"] for item in evidence
        if item["label"] != "Neutral" and item["score"] >= EVIDENCE_THRESHOLD
    }
    if len(decisive) == 2:
        return "Conflicting evidence", evidence
    if not decisive:
        return "Insufficient evidence", evidence
    verdict = decisive.pop()
    evidence.sort(
        key=lambda item: (item["label"] == verdict, item["score"]), reverse=True
    )
    return verdict, evidence
