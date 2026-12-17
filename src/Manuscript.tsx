import { useEffect, useRef, useState, type FormEvent } from "react"
import { ArrowRight, Paperclip, Globe2, FileText, ScanSearch, Quote, Library, ListChecks } from "lucide-react"

import { ReportPage, type Report } from "./Report"

const storageKey = "citeguard-last-report"

function previousReport(): Report | undefined {
  try {
    const saved = sessionStorage.getItem(storageKey)
    if (saved) return JSON.parse(saved)
  } catch { /* Tab storage may be disabled. */ }
}

export default function Manuscript({ showingReport }: { showingReport: boolean }) {
  const [file, setFile] = useState<File>()
  const [count, setCount] = useState(0)
  const [report, setReport] = useState<Report | undefined>(previousReport)
  const [filename, setFilename] = useState(report?.filename ?? "")
  const [error, setError] = useState("")
  const [busy, setBusy] = useState(false)
  const controller = useRef<AbortController | null>(null)
  useEffect(() => {
    if (!busy && report && !error) {
      try {
        sessionStorage.setItem(storageKey, JSON.stringify(report))
      } catch { /* Oversized reports stay available in memory. */ }
    }
  }, [report, busy, error])

  function reset() {
    setReport(undefined)
    setFilename("")
    setError("")
    try { sessionStorage.removeItem(storageKey) } catch { /* Storage unavailable. */ }
  }

  async function scan(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    reset()
    if (!file || !file.name.toLowerCase().endsWith(".pdf")) {
      setError("Choose a manuscript PDF.")
      return
    }
    const data = new FormData(event.currentTarget)
    data.set("manuscript", file)
    controller.current = new AbortController()
    setBusy(true)
    setFilename(file.name)
    window.location.hash = "/report"
    try {
      const response = await fetch("/api/scan", {method: "POST", body: data, signal: controller.current.signal})
      if (!response.ok) {
        setError((await response.json()).error)
        return
      }
      const reader = response.body!.pipeThrough(new TextDecoderStream()).getReader()
      let buffer = ""
      while (true) {
        const chunk = await reader.read()
        if (chunk.done) throw new Error("Incomplete scan")
        buffer += chunk.value
        const lines = buffer.split("\n")
        buffer = lines.pop()!
        for (const line of lines) {
          const message = JSON.parse(line)
          if (message.done) return
          if (message.rows) setReport({ ...message, filename: file.name })
          else setReport(previous => previous && ({
            ...previous,
            rows: previous.rows.map((row, i) => i === message.index ? {...row, ...message} : row),
          }))
        }
      }
    } catch {
      setError(controller.current.signal.aborted ? "Scan stopped." : "Scan interrupted. Check the server and retry.")
      setReport(previous => previous && ({ ...previous, rows: previous.rows.map(row =>
        row.verdict === "Pending" ? {...row, verdict: "Unchecked"} : row) }))
    } finally {
      setBusy(false)
    }
  }

  return <>
    {showingReport && <ReportPage filename={filename} report={report} busy={busy}
      error={error} stop={() => controller.current?.abort()}/>}
    <main hidden={showingReport} className="workspace shell">
    <div className="intro">
      <h1>Verify every <em>citation.</em></h1>
      <p>Upload a research paper to check its claims against the original sources.</p>
    </div>
    <form onSubmit={scan} className="panel uploader">
      <fieldset disabled={busy}>
        <label className="dropzone" onDragOver={event => event.preventDefault()}
          onDrop={event => {
            event.preventDefault()
            if (!busy) { reset(); setFile(event.dataTransfer.files[0]) }
          }}>
          <div className="folder" aria-hidden="true"><div><Quote size={19} fill="currentColor"/><i/><i/></div><span/></div>
          <strong className="wrap-anywhere">{file?.name || "Drop your research paper here"}</strong>
          <span className="text-sm text-slate-500">{file ? "Click to replace PDF" : <>or <b className="text-indigo-700">browse files</b> to upload</>}</span>
          <span className="text-xs text-slate-500 mt-2">Text-based PDF · 20 MB total</span>
          <input aria-label="Manuscript PDF" type="file" accept=".pdf" className="absolute inset-0 w-full h-full cursor-pointer opacity-0"
            onChange={event => { reset(); setFile(event.target.files?.[0]) }}/>
        </label>
        <div className="actions">
          <label className="relative flex items-center gap-2 text-slate-700 focus-within:ring-2">
            <Paperclip size={17}/>{count ? `${count} reference PDFs` : "Add references"}
            <input aria-label="Add reference PDFs" type="file" name="papers" multiple accept=".pdf"
              onChange={event => {reset(); setCount(event.target.files?.length ?? 0)}}
              className="absolute inset-0 opacity-0 w-full cursor-pointer"/>
          </label>
          <label className="flex items-center gap-2 cursor-pointer"><Globe2 size={17}/>Online lookup
            <input className="switch" type="checkbox" name="online" value="true" defaultChecked onChange={reset}/>
          </label>
          <button className="primary" type="submit">{busy ? <><ScanSearch size={19}/>Scanning…</> : <>Scan paper <ArrowRight size={18}/></>}</button>
        </div>
      </fieldset>
      <p className="text-xs text-slate-500 px-2 pb-1">Online lookup uses paper titles or IDs to search OpenAlex and fetch public PDFs.</p>
      {(report || busy) && <a href="#/report" className="mt-4 flex items-center justify-center gap-2 text-sm font-semibold underline underline-offset-4">
        {busy ? "View ongoing scan" : "Open citation report"} · {filename}<ArrowRight size={16}/>
      </a>}
      {error && <p role="alert" className="mt-4 text-rose-700">{error}</p>}
    </form>
    {!report && <div className="steps">
      <div><FileText/><strong>Find claims</strong><p>Identify cited statements in your paper.</p></div>
      <div><Library/><strong>Trace sources</strong><p>Locate references and rank relevant passages.</p></div>
      <div><ListChecks/><strong>Review evidence</strong><p>Compare highlighted text and model scores.</p></div>
    </div>}
    </main>
  </>
}
