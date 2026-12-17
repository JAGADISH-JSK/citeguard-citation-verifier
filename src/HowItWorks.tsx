import {
  ArrowDown, BookOpenCheck, FileSearch, Files, FolderSearch, Globe2, ListOrdered,
  Merge, ScanText, Scale, Search, TextSearch, type LucideIcon,
} from "lucide-react"

function Step({ icon: Icon, title, method, children }: {
  icon: LucideIcon
  title: string
  method: string
  children: React.ReactNode
}) {
  return <div className="flow-step">
    <Icon size={21} aria-hidden="true"/>
    <div className="min-w-0">
      <strong>{title}</strong>
      <div className="text-xs font-semibold text-indigo-700 wrap-anywhere my-1">{method}</div>
      <p>{children}</p>
    </div>
  </div>
}

function Arrow() {
  return <ArrowDown aria-hidden="true" size={21} className="mx-auto text-slate-500"/>
}

export default function HowItWorks({ manual }: { manual: boolean }) {
  return <div className="flow">
    {manual ? <Step icon={Files} title="Choose the claim and source" method="Manual pairing">
      Enter one statement and attach the PDF that should support it.
    </Step> : <>
      <Step icon={ScanText} title="Find cited statements" method="pypdf + regular expressions">
        Extract text page by page. Match numbered citations like [3] and author–year citations like (Smith, 2020) to bibliography entries. Check each cited sentence against each matched reference.
      </Step>
      <Arrow/>
      <Step icon={FolderSearch} title="Find the cited paper" method="Title normalization and matching">
        Compare the reference title with the first page of each uploaded or server-side sample PDF, ignoring case, spaces and punctuation.
      </Step>
      <div className="flow-branches">
        <Step icon={Files} title="Local match" method="Unique title match">
          Use the matching PDF even when online lookup is on.
        </Step>
        <Step icon={Globe2} title="No local match" method="Optional online lookup">
          Use an arXiv or ACL identifier, or search OpenAlex by DOI or title for a public PDF.
        </Step>
      </div>
      <p className="text-center">If no PDF is available, the check ends with <strong>Source unavailable</strong>.</p>
    </>}
    <Arrow/>
    <Step icon={FileSearch} title="Divide the source into passages" method="pypdf + sliding window">
      Keep each page number and split its text into passages of up to 110 words. Adjacent passages on the same page share 30 words to preserve context.
    </Step>
    <div className="flow-branches">
      <Step icon={TextSearch} title="Find matching terms" method="BM25">
        Rank passages by shared keywords, giving more weight to rare terms and accounting for passage length.
      </Step>
      <Step icon={Search} title="Find similar meanings" method="all-MiniLM-L12-v2 + cosine similarity">
        Turn the claim and passages into numerical vectors. Compare their directions to find paraphrases.
      </Step>
    </div>
    <Step icon={Merge} title="Combine both rankings" method="Reciprocal Rank Fusion (RRF)">
      Give more points to higher positions in each list. Add the points and keep up to 12 candidates.
    </Step>
    <Arrow/>
    <Step icon={ListOrdered} title="Rerank the candidates" method="ms-marco-MiniLM-L-6-v2 · Cross-encoder">
      Read each passage together with the claim to score relevance. Send the top three passages to the verifier.
    </Step>
    <Arrow/>
    <Step icon={Scale} title="Check each passage" method="nli-deberta-v3-large · Natural language inference">
      DeBERTa predicts whether the passage supports the claim, contradicts it or is neutral. Softmax converts the model outputs into scores for these three labels.
    </Step>
    <Arrow/>
    <Step icon={BookOpenCheck} title={manual ? "Review the verdict" : "Review the citation report"} method="80% decision threshold + shared-word highlighting">
      Support or contradiction counts when its model score reaches 80%. Both directions yield Conflicting evidence. Neither yields Insufficient evidence. <mark>Sky blue</mark> marks shared words.
    </Step>
    <details className="mt-4">
      <summary className="cursor-pointer font-semibold">How to read the scores</summary>
      <p className="mt-2">Cosine similarity measures relatedness from −1 to 1. Even a highly related passage can contradict the claim. The model score measures confidence in each passage label. The 80% threshold is uncalibrated.</p>
    </details>
  </div>
}
