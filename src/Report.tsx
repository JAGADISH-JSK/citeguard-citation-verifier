import { useState } from "react"
import { ArrowLeft, Download, Search, X, LoaderCircle } from "lucide-react"
import { Comparison, type Match } from "./Comparison"

type Row = {
  sentence: string
  page: number
  marker: string
  key: string
  reference: string
  verdict: string
  source?: string
  evidence?: Match[]
}

export type Report = { filename: string, rows: Row[], pages: number, blank: number }

const tones: Record<string, string> = {
  Supported: "bg-emerald-50 text-emerald-800",
  Contradicted: "bg-rose-50 text-rose-800",
  "Conflicting evidence": "bg-purple-50 text-purple-800",
  "Insufficient evidence": "bg-amber-50 text-amber-900",
  Pending: "bg-indigo-50 text-indigo-700",
}

function Finding({ row }: { row: Row }) {
  return <article className="p-5 sm:p-6 space-y-5">
    <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
      <span className="text-slate-600">Page {row.page} · {row.marker}</span>
      <strong className={`rounded-full px-3 py-1 text-xs ${tones[row.verdict] ?? "bg-slate-100 text-slate-700"}`}>{row.verdict}</strong>
    </div>
    {row.evidence?.length ? <Comparison claim={row.sentence} evidence={row.evidence} source={row.source}/> :
      <p className="leading-7 font-medium">{row.sentence}</p>}
    <h3 className="font-bold">Cited reference</h3>
    <p className="text-sm leading-6 text-slate-600">{/^\d+$/.test(row.key) && `[${row.key}] `}{row.reference || "Could not identify a unique bibliography entry."}</p>
    {row.verdict === "Source unavailable" && <p className="text-sm text-slate-600">Add the referenced PDF and rescan to check this citation.</p>}
  </article>
}


type ReportProps = {
  filename: string
  report?: Report
  busy: boolean
  error: string
  stop: () => void
}

export function ReportPage({ filename, report, busy, error, stop }: ReportProps) {
  const [exporting, setExporting] = useState(false)
  const [exportError, setExportError] = useState("")
  async function download() {
    if (!report || exporting || busy) return
    setExporting(true)
    setExportError("")
    try {
      const { downloadReport } = await import("./reportPdf")
      await downloadReport(report)
    } catch {
      setExportError("Could not generate the PDF. Please retry the download.")
    } finally {
      setExporting(false)
    }
  }
  const [filter, setFilter] = useState("All")
  const [search, setSearch] = useState("")
  const [selected, setSelected] = useState(0)
  const rows = report?.rows ?? []
  const counts = new Map<string, number>()
  for (const row of rows) counts.set(row.verdict, (counts.get(row.verdict) ?? 0) + 1)
  const pending = counts.get("Pending") ?? 0
  const completed = rows.length - pending - (counts.get("Unchecked") ?? 0)
  const query = search.trim().toLowerCase()
  const filtered = rows.map((row, index) => ({ row, index })).filter(({ row }) =>
    (filter === "All" || row.verdict === filter) &&
    [row.sentence, row.reference, row.marker, row.key].some(text => text.toLowerCase().includes(query)))
  const current = filtered.find(entry => entry.index === selected) ?? filtered[0]
  const labels = ["All", ...counts.keys()]
  if (!labels.includes(filter)) labels.push(filter)

  return <main className="shell report-page py-8">
    <a href="#/" className="inline-flex items-center gap-2 text-sm font-semibold text-slate-600 hover:underline">
      <ArrowLeft size={16}/>Back to scanner
    </a>
    <div className="flex flex-wrap items-center justify-between gap-4 mt-6 mb-5">
      <div className="min-w-0">
        <h1 className="text-3xl sm:text-4xl tracking-tight">Citation report</h1>
        <p className="mt-2 text-sm text-slate-600 wrap-anywhere">{filename}{report && ` · ${report.pages} pages`}</p>
      </div>
      <div className="flex flex-wrap items-center gap-4 text-sm">
        <span role="status" className="flex items-center gap-2">
          {busy && <LoaderCircle size={17} className="animate-spin"/>}
          {report ? `${completed} of ${rows.length} checks finished` : busy ? "Reading manuscript…" : ""}
        </span>
        {busy && <button onClick={stop} className="rounded-lg bg-slate-100 px-3 py-2"><X size={16}/>Stop scan</button>}
        {report && !busy && !pending && !error && <button className="primary" disabled={exporting}
          onClick={download} title="Include all citations, regardless of filters">
          {exporting ? <><LoaderCircle className="animate-spin" size={17}/>Preparing PDF…</> :
            <><Download size={17}/>Download PDF</>}
        </button>}
      </div>
    </div>
    {busy && <progress aria-label="Scan progress" className="w-full mb-4 h-1.5" max={rows.length || 1} value={rows.length ? completed : undefined}/>}
    {error && <p role="alert" className="mb-5 text-rose-700">{error}</p>}
    {exportError && <p role="alert" className="mb-5 text-rose-700">{exportError}</p>}
    {!!report?.blank && <p className="mb-4 text-sm text-slate-600">Pages without extractable text · {report.blank}</p>}
    {!busy && !error && !report && <p>Start a scan to view a report in this tab.</p>}
    {report && !rows.length && <p className="panel p-6">No numbered or author–year citations detected. Check that the manuscript has selectable text and inline citations.</p>}
    {!!rows.length && <>
      <div className="flex flex-wrap gap-2 mb-6" role="group" aria-label="Filter by verdict">
        {labels.map(label => <button key={label} aria-pressed={filter === label}
          onClick={() => {setFilter(label); setSelected(0)}}
          className={`rounded-xl text-sm px-4 py-3 font-semibold ${filter === label ? "bg-indigo-600 text-white" : "bg-slate-100"}`}>
          {label} <b className="tabular-nums">{label === "All" ? rows.length : counts.get(label) ?? 0}</b>
        </button>)}
      </div>
      <div className="report-columns">
        <section className="panel overflow-hidden">
          <div className="p-4 border-b border-slate-200">
            <h2 className="mb-3">Citations ({filtered.length})</h2>
            <label className="flex gap-2 items-center bg-slate-100 rounded-lg px-3 py-2">
              <Search size={16}/>
              <input type="search" aria-label="Search citations" placeholder="Search claims or references" value={search}
                onChange={event => {setSearch(event.target.value); setSelected(0)}}
                className="w-full min-w-0 text-sm font-normal"/>
            </label>
          </div>
          <div className="citation-list divide-y divide-slate-200">
            {filtered.map(({ row, index }) => <button key={index} aria-current={current?.index === index}
              onClick={() => setSelected(index)} className="w-full flex-col items-start! text-left p-4 text-sm hover:bg-slate-50">
              <span className="flex items-center justify-between w-full gap-2">
                <span className="text-xs text-slate-500">Page {row.page}</span>
                <span className={`px-2 py-1 rounded-lg text-xs font-semibold ${tones[row.verdict] ?? "bg-slate-100"}`}>{row.verdict}</span>
              </span>
              <span className="line-clamp-2 leading-6 wrap-anywhere">{row.sentence}</span>
              <span className="text-xs text-slate-600 truncate max-w-full">{/^\d+$/.test(row.key) ? `[${row.key}]` : row.marker}</span>
            </button>)}
          </div>
        </section>
        <section className="panel wrap-anywhere">
          <div className="bar"><h2>Claim and evidence</h2></div>
          {current ? <Finding key={current.index} row={current.row}/> :
            <div className="p-6 text-sm">No matching citations.
              <button className="underline mt-3" onClick={() => { setFilter("All"); setSearch("") }}>Clear filters</button>
            </div>}
        </section>
      </div>
    </>}
  </main>
}
