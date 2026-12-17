"""Extract cited sentences and resolve their sources independently."""
import json
import re
from functools import lru_cache
from urllib.parse import urlencode
import unicodedata
from collections import defaultdict
from io import BytesIO
from pathlib import Path
from urllib.request import HTTPRedirectHandler, build_opener

from pypdf import PdfReader
from pypdf.errors import PyPdfError

from citeguard import verify

YEAR = r"(?:19|20)\d{2}[a-z]?"
NAME = r"[A-ZÀ-Þ][^\W\d_]+(?:[-’'][^\W\d_]+)*"
AUTHORS = rf"({NAME})(?: et al\.?| (?:and|&) {NAME})?"
PAREN = re.compile(rf"{AUTHORS},?\s+({YEAR})\b")
NARRATIVE = re.compile(rf"{AUTHORS}\s*\(({YEAR})\)")
MARKER = re.compile(rf"\[\s*\d{{1,4}}(?:\s*[,;–—-]\s*\d{{1,4}})*\s*\]|\([^()]*?\b{YEAR}\b[^()]*?\)|{NARRATIVE.pattern}")
NUMBERED = re.compile(r"(?m)^[ \t]*(?:\[(\d+)\]|(\d{1,3})[.)])[ \t]+")
HEADING = re.compile(r"(?im)^[ \t]*(?:\d+\.?\s+)?(?:references|bibliography|works cited|literature cited)\s*:?\s*$")
APPENDIX = re.compile(r"(?im)^(?:appendix\b|[A-Z]\s+Appendix\b|supplementary material\s*$)")


def normalize(text):
    text = unicodedata.normalize("NFKC", text)
    return re.sub(r"(?<=\w)-\s*\n(?=[a-z])", "", text).strip()


def compact(text):
    return re.sub(r"\W+", "", text.casefold())


def read_pages(data):
    try:
        reader = PdfReader(BytesIO(data))
        if reader.is_encrypted and not reader.decrypt(""):
            raise ValueError("Upload an unlocked manuscript.")
        pages = [normalize(page.extract_text() or "") for page in reader.pages]
    except (PyPdfError, OSError, IndexError, KeyError) as exc:
        raise ValueError("Could not read this PDF.") from exc
    if not any(pages):
        raise ValueError("No readable text found. Use a PDF with selectable text.")
    return pages


def bibliography(text):
    refs = defaultdict(list)
    numbers = list(NUMBERED.finditer(text))
    if numbers:
        for i, match in enumerate(numbers):
            end = numbers[i + 1].start() if i + 1 < len(numbers) else len(text)
            entry = " ".join(text[match.end():end].split())
            refs[match[1] or match[2]].append(entry)
        return refs

    # Locate publication years, then walk back over wrapped author lines.
    text = re.sub(rf"\.\n(?={YEAR}\.)", ". ", text)
    lines = [line.strip() for line in text.splitlines() if line.strip()]
    starts = []
    previous = -1
    for i, line in enumerate(lines):
        year = re.search(rf"(?:\.\s+|\()({YEAR})\)?[.:]", line)
        if not year:
            continue
        start = i
        while start > previous + 1 and (not lines[start-1].endswith((".", "?", "!"))
                                        or re.search(r"\b[A-Z]\.$", lines[start-1])):
            start -= 1
        authors = " ".join(lines[start:i] + [line[:year.start()]])
        first = re.split(r",| and | & | et al", authors)[0].strip()
        if not first:
            continue
        key = first.split()[-1].casefold() + year[1]
        starts.append((start, key))
        previous = i
    for i, (start, key) in enumerate(starts):
        end = starts[i+1][0] if i+1 < len(starts) else len(lines)
        refs[key].append(" ".join(lines[start:end]))
    return refs


def keys(marker):
    if marker.startswith("["):
        for part in re.split("[,;]", marker[1:-1]):
            bounds = [int(n) for n in re.findall(r"\d+", part)]
            if bounds[-1] - bounds[0] > 100 or bounds[-1] < bounds[0]:
                yield part.strip()
            else:
                yield from map(str, range(bounds[0], bounds[-1] + 1))
    elif marker.startswith("("):
        for match in PAREN.finditer(marker):
            yield match[1].casefold() + match[2]
    else:
        match = NARRATIVE.fullmatch(marker)
        yield match[1].casefold() + match[2]


def scan(pages):
    document = "\f".join(pages)
    heading = HEADING.search(document)
    body, references = document, ""
    if heading:
        references = document[heading.end():]
        appendix = APPENDIX.search(references)
        end = heading.end() + appendix.start() if appendix else len(document)
        references = document[heading.end():end]
        body = document[:heading.start()] + "\f" * document[heading.start():end].count("\f") + "\n\n" + document[end:]
    refs = bibliography(re.sub(r"(?m)^\d{1,5}[ \t]*$", "", references.replace("\f", "\n")))
    rows = []
    # Keep page separators until each citation has been assigned a page.
    body = re.sub(r"(?m)^\d{1,5}[ \t]*$", "", body)
    body = re.sub(r"(?im)^(?:abstract|\d+(?:\.\d+)* +[A-Z][^\n.!?]{1,55})$", "\n\n", body)
    body = re.sub(r"(?<=\w)\n(?=et al\.)", " ", body)
    for sentence in re.finditer(r".+?(?:(?<!et al)(?<!e\.g)(?<!i\.e)[.!?](?=\s|$)|\n\n|$)", body, re.S):
        raw = sentence[0]
        seen = set()
        for match in MARKER.finditer(raw):
            marker = " ".join(match[0].split())
            for key in keys(marker):
                if key in seen:
                    continue
                seen.add(key)
                claim = MARKER.sub(lambda m: m[0].split("(")[0] if m[0][0].isalpha() else "", raw)
                claim = re.sub(r"\s+([.,;])", r"\1", " ".join(claim.split()))
                entries = refs.get(key, [])
                if len(claim.split()) < 2:
                    claim = ""
                rows.append(dict(page=body.count("\f", 0, sentence.start()+match.start())+1,
                                 sentence=" ".join(raw.split()), claim=claim, marker=marker,
                                 key=key, reference=entries[0] if len(entries)==1 else "",
                                 verdict="Pending" if claim and len(entries)==1 else
                                 "Review citation" if not claim or entries else "Reference unmatched"))
    return rows


def source_url(reference):
    arxiv = re.search(r"(?i)arxiv(?:\.org/(?:abs|pdf)/|:\s*)(\d{4}\.\d{4,5}(?:v\d+)?)", reference)
    if arxiv:
        return "https://arxiv.org/pdf/" + arxiv[1]
    acl = re.search(r"(?i)(?:aclanthology.org/|10\.18653/v1/)([a-z]\d\d-\d+|\d{4}\.[\w-]+\.\d+)", reference)
    if acl:
        return "https://aclanthology.org/" + acl[1] + ".pdf"


class DirectOnly(HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


def download(url):
    with build_opener(DirectOnly).open(url, timeout=10) as response:
        data = response.read(20 * 1024 ** 2 + 1)
    if len(data) <= 20 * 1024 ** 2 and data.startswith(b"%PDF-"):
        return data


def reference_title(reference):
    # Author-year bibliographies normally put the work title after the year.
    quoted = re.search(r'[“"]([^”"]+)[”"]', reference)
    if quoted:
        return quoted[1].strip("., ")
    parts = re.split(rf"\b{YEAR}\)?[.:]\s+", reference, maxsplit=1)
    if len(parts) == 2:
        return parts[1].split(". ")[0].strip(". ")
    return ""


def metadata_url(reference):
    title = reference_title(reference)
    doi = re.search(r"(?i)\b10\.\d{4,9}/[-._;()/:a-z0-9]+", reference)
    if doi:
        params = {"filter": "doi:" + doi[0].rstrip(".")}
    elif len(compact(title)) >= 15:
        params = {"filter": "title.search:" + title[:250]}
    else:
        return None
    query = urlencode({**params, "per_page": 5, "select": "title,doi,locations,authorships"})
    with build_opener(DirectOnly).open("https://api.openalex.org/works?" + query, timeout=6) as response:
        works = json.loads(response.read(2_000_000))["results"]
    for work in works:
        if not doi:
            authors = work.get("authorships") or []
            author = authors[0]["author"].get("display_name") if authors else None
            if not author or compact(author.split()[-1]) not in compact(reference.split(title)[0]):
                continue
            if compact(work.get("title") or "") != compact(title):
                continue
        for location in work.get("locations") or []:
            url = location.get("pdf_url") or ""
            if re.fullmatch(r"https://(?:arxiv\.org/pdf/|aclanthology\.org/|openreview\.net/pdf\?id=|proceedings\.mlr\.press/|papers\.nips\.cc/|proceedings\.neurips\.cc/|openaccess\.thecvf\.com/|www\.jmlr\.org/|jmlr\.org/)[\w./-]+", url):
                return url
        acl = source_url(work.get("doi") or "")
        if acl:
            return acl


@lru_cache(maxsize=6)
def online_source(reference):
    url = source_url(reference) or metadata_url(reference)
    if not url:
        raise ValueError("No accessible source")
    data = download(url)
    if not data:
        raise ValueError("No PDF returned")
    title = compact(reference_title(reference))
    if len(title) >= 20:
        first = PdfReader(BytesIO(data)).pages[0].extract_text() or ""
        if title not in compact(normalize(first)):
            raise ValueError("PDF title mismatch")
    return url, data


def local_source(reference, library):
    # Match a continuous title from the bibliography against the source title page.
    title = reference_title(reference)
    titles = [compact(title)] if title else [compact(part) for part in re.split(r'\.\s+|[“”"]', reference)]
    matches = []
    for name, data, title_page in library:
        if any(len(candidate) >= (15 if title else 24) and candidate in title_page for candidate in titles):
            matches.append((name, data))
    if len(matches) == 1:
        return matches[0]
    return None, None


def check_sources(rows, manuscript, attachments, online, lock):
    groups = defaultdict(list)
    for index, row in enumerate(rows):
        if row["verdict"] == "Pending":
            groups[row["reference"]].append(index)
    library = []
    for path in Path(__file__).with_name("sample-papers").glob("*.pdf"):
        attachments.setdefault(path.name, path.read_bytes())
    for name, data in attachments.items():
        if data == manuscript:
            continue
        try:
            title_page = compact(normalize(PdfReader(BytesIO(data)).pages[0].extract_text() or "")[:1500])
            library.append((name, data, title_page))
        except (PyPdfError, ValueError, IndexError, OSError):
            continue
    for reference, indices in groups.items():
        name, data = local_source(reference, library)
        if not data and online:
            try:
                name, data = online_source(reference)
            except (OSError, ValueError, PyPdfError, KeyError, IndexError):
                pass
        for index in indices:
            verdict, evidence = "Source unavailable", []
            if data and data != manuscript:
                try:
                    with lock:
                        verdict, evidence = verify(rows[index]["claim"], data)
                except (ValueError, PyPdfError):
                    verdict = "Source unreadable"
                except (OSError, RuntimeError, ImportError):
                    verdict = "Verification failed"
            yield dict(index=index, verdict=verdict, evidence=evidence, source=name)
