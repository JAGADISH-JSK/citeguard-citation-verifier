<div align="center">

# 🛡️ CiteGuard

### Verify what papers *claim* against what their citations actually *say*.

An NLP pipeline that turns academic PDFs into claim–citation pairs, retrieves the cited evidence, and judges whether each citation truly supports the claim.

![Python](https://img.shields.io/badge/Python-3.10%2B-3776AB?logo=python&logoColor=white)
![NLP](https://img.shields.io/badge/NLP-NLI%20%7C%20SBERT%20%7C%20FAISS-7C3AED)
![Status](https://img.shields.io/badge/status-active%20development-F59E0B)
![License](https://img.shields.io/badge/license-MIT-22C55E)

[Overview](#-overview) · [Pipeline](#-pipeline) · [Features](#-features) · [Quick Start](#-quick-start) · [Structure](#-project-structure)

</div>

---

## 📖 Overview

Academic papers are full of sentences like *"X improves accuracy by 12% [14]"*. Reviewers and readers rarely have time to check whether reference [14] really says that. **CiteGuard** automates this check.

Given a PDF, CiteGuard:

1. Extracts text, sections, and the reference list
2. Finds in-text citations and the claims attached to them
3. Retrieves the relevant passages from the cited sources
4. Runs entailment and numerical checks
5. Returns a verdict for every citation: **Supported**, **Contradicted**, or **Insufficient evidence**

## 🧭 Pipeline

```mermaid
flowchart TD
    A[📄 Academic PDF] --> B[01 Document Processing]
    B --> C[02 Citation & Claim Mining]
    C --> D[03 Source Resolution]
    D --> E1[BM25 / TF-IDF]
    D --> E2[SBERT + FAISS]
    E1 --> F[Merged Candidate Pool]
    E2 --> F
    F --> G[05 Evidence Re-ranking<br/>Cross-Encoder]
    G --> H1[Ensemble NLI<br/>RoBERTa + DeBERTa]
    G --> H2[Numerical Check]
    H1 --> I[Confidence-Weighted Verdict]
    H2 --> I
    I --> J[07 Citation Graph Consistency]
    J --> K[08 Citation Verdict]
    K --> L[09 Web Dashboard]
```

| Stage | What it does |
|---|---|
| **01 Document processing** | PDF text extraction with page numbers and paragraphs, section detection, reference-section extraction |
| **02 Citation & claim mining** | Detects citation formats, handles single and grouped citations, maps each to its page and paragraph |
| **03 Source resolution** | Resolves each reference to a retrievable source |
| **Hybrid retrieval** | Lexical (BM25/TF-IDF) plus semantic (SBERT + FAISS) search, merged into one candidate pool |
| **05 Re-ranking** | Cross-encoder scores and re-orders candidate evidence |
| **Verification** | Ensemble NLI (RoBERTa + DeBERTa) and a numerical/structured check, combined by confidence |
| **07 Graph consistency** | Cross-checks verdicts across the citation graph |
| **08 / 09 Verdict & UI** | Final label per citation, shown on a web dashboard |

## ✨ Features

- 🔎 **Claim–citation extraction** from real academic PDF layouts
- 🧠 **Hybrid retrieval**: lexical and dense search for better recall
- ⚖️ **Ensemble NLI** with confidence weighting instead of trusting a single model
- 🔢 **Numerical verification** to catch wrong figures and percentages
- 🕸️ **Citation graph consistency** checks
- 📊 **Interactive dashboard** to inspect every claim, its evidence, and its verdict
- 🧩 **Modular design** with shared JSON schemas between components

## 🚀 Quick Start

> ⚠️ Replace commands below with the exact ones from your repo if they differ.

```bash
# 1. Clone
git clone https://github.com/JAGADISH-JSK/citeguard-citation-verifier.git
cd citeguard-citation-verifier

# 2. Create environment
python -m venv .venv
source .venv/bin/activate        # Windows: .venv\Scripts\activate

# 3. Install dependencies
pip install -r requirements.txt

# 4. Configure environment
cp .env.example .env             # then fill in your values

# 5. Run
python -m citeguard              # or: your backend / dashboard entry point
```

### Example output

```json
{
  "claim": "The proposed model improves accuracy by 12%.",
  "citation": "[14]",
  "page": 4,
  "verdict": "supported",
  "confidence": 0.87
}
```

## 🗂️ Project Structure

```text
citeguard/
├── schemas/
│   ├── claim_citation_pair.schema.json
│   ├── evidence_result.schema.json
│   └── verification_result.schema.json
├── src/citeguard/
│   ├── document_processing/     # PDF extraction, sections, citation extraction
│   ├── evidence_retrieval/      # BM25/TF-IDF, SBERT/FAISS, re-ranking
│   ├── verification/            # NLI ensemble, numerical checks
│   ├── backend/                 # Orchestration / API
│   ├── frontend/                # Web dashboard
│   └── schemas.py
├── .env.example
└── README.md
```

## 🗺️ Roadmap

- [x] PDF text, section and reference extraction
- [x] In-text citation detection (single and grouped)
- [x] Shared JSON schemas across modules
- [x] Integration checkpoint: PDF → Claims → Evidence → Verification → UI
- [ ] Production-quality dashboard
- [ ] Larger evaluation on benchmark citation datasets
- [ ] Deployment

## 🤝 Contributing

1. Fork the repo and create a branch: `git checkout -b feature/your-feature`
2. Commit your changes: `git commit -m "Add your feature"`
3. Push and open a Pull Request

## 📄 License

Distributed under the MIT License. See `LICENSE` for details.

---

<div align="center">
Built at RV University, Bengaluru · If CiteGuard helps you, give it a ⭐
</div>
