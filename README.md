# CiteGuard

Verify a pasted claim against a cited PDF. The app returns a verdict, evidence excerpts, and PDF page numbers.

## Run locally

Install Node.js 22.12+ and Python, then run these commands from the project directory.

```powershell
python -m pip install -r requirements.txt
npm.cmd ci
npm.cmd run build
python app.py
```

Flask serves the React build at the root URL. After frontend edits, rebuild or start `npm.cmd run dev` in another terminal and open the Vite URL for live updates. Vite forwards multipart requests to Flask at `POST /api/verify` with fields `claim` and `source`.

Open http://127.0.0.1:5050 and upload a manuscript with selectable text. The default scan streams citation checks from `POST /api/scan`. Use **Single claim** for manual verification.

The first check loads MiniLM embeddings and DeBERTa NLI weights. If the models are absent from your Hugging Face cache, it downloads them on first use. The NLI weights are about 1.7 GB. Subsequent checks reuse the models and up to four recently indexed PDFs in memory.

CiteGuard indexes overlapping 110-word passages on each readable page. It combines BM25 and embedding rankings, reranks up to 12 candidates with the MS MARCO MiniLM cross-encoder, then runs DeBERTa on the top three. It caches up to 64 claim checks per indexed paper. Sky blue marks shared terms. Cosine similarity measures semantic relatedness. The NLI score measures model confidence in a passage label. The 0.80 decision threshold is uncalibrated. Strong evidence in both directions produces **Conflicting evidence**.

The scanner matches numbered and author–year citations to bibliography entries. Supply optional reference PDFs or place them in `sample-papers`. CiteGuard checks title text on their first pages. Online lookup uses explicit arXiv or ACL Anthology IDs, or searches OpenAlex by DOI or title for PDFs on supported public repositories. Disable the checkbox to use local papers only. Total uploads must fit within 20 MB.

Review grouped citations carefully. Each reference is checked against the whole sentence. Complex layouts, split citations and unusual bibliography formats can cause missed or incorrect matches. Image-only pages require OCR before upload.
