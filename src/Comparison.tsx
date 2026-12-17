import { useState } from "react"
import { ArrowUpRight, ChevronLeft, ChevronRight } from "lucide-react"
import { highlightParts } from "./highlight"

export type Match = {
  passage: { page: number, text: string }
  label: string
  score: number
  rank: number
  similarity: number
  passages: number
  candidates: number
}

function Highlight({ text, other }: { text: string, other: string }) {
  return <>{highlightParts(text, other).map((part, i) =>
    part.shared ? <mark key={i}>{part.text}</mark> : part.text
  )}</>
}

export function Comparison({ claim, evidence, source, href }: {
  claim: string, evidence: Match[], source?: string, href?: string
}) {
  const [index, setIndex] = useState(0)
  const item = evidence[index] ?? evidence[0]
  const url = href || (source?.startsWith("https://") ? source : "")
  return <div className="comparison">
    <div className="flex flex-wrap gap-3 items-center justify-between">
      <p className="text-sm font-semibold">{item.passages} passages indexed · {item.candidates} reranked</p>
      <div className="flex items-center gap-2 text-sm font-semibold">
        <button aria-label="Previous evidence" disabled={!index} onClick={() => setIndex(index-1)}><ChevronLeft size={18}/></button>
        {index+1} / {evidence.length}
        <button aria-label="Next evidence" disabled={index>=evidence.length-1} onClick={() => setIndex(index+1)}><ChevronRight size={18}/></button>
      </div>
    </div>
    <div className="grid gap-3 mt-4 xl:grid-cols-2">
      <section><h4>Manuscript claim</h4><Highlight text={claim} other={item.passage.text}/></section>
      <section><h4>Source page {item.passage.page} · Relevance rank {item.rank}</h4>
        <Highlight text={item.passage.text} other={claim}/></section>
    </div>
    <div className="flex flex-wrap items-center gap-x-5 gap-y-2 mt-4 text-sm font-semibold">
      <span className="text-sky-800"><mark>Shared words</mark></span>
      <span>Cosine similarity {item.similarity.toFixed(2)}</span>
      <span>{item.label} · {Math.round(item.score*100)}% model score</span>
    </div>
    {url ? <a className="mt-3 inline-flex items-center gap-1 text-indigo-700 text-sm font-bold" href={url+"#page="+item.passage.page} target="_blank" rel="noreferrer">Open source page <ArrowUpRight size={16}/></a> :
      <p className="text-sm text-slate-500 mt-2">{source}</p>}
  </div>
}
