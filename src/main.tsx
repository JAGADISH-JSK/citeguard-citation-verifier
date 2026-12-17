import { useEffect, useRef, useState, type FormEvent } from "react"
import { createRoot } from "react-dom/client"
import {
  CircleHelp, FileText, History, LoaderCircle, LockKeyhole, Moon, Sun,
  Quote, RotateCcw, ScanSearch, Search, ShieldCheck, UploadCloud, X,
} from "lucide-react"
import "@fontsource-variable/inter/index.css"
import "@fontsource-variable/manrope/index.css"
import "@fontsource/dm-serif-display/latin-400-italic.css"
import { Comparison, type Match } from "./Comparison"
import "./style.css"
import Manuscript from "./Manuscript"
import HowItWorks from "./HowItWorks"

type Result = {
  verdict: string
  evidence: Match[]
}

type Check = { claim: string, file: File, result: Result }

const colors: Record<string, string> = {
  Supported: "bg-emerald-50 text-emerald-800",
  Contradicted: "bg-rose-50 text-rose-800",
  "Conflicting evidence": "bg-purple-50 text-purple-800",
  "Insufficient evidence": "bg-amber-50 text-amber-900",
}

function Evidence({ result, file, claim }: Check) {
  const [url, setUrl] = useState("")
  useEffect(() => {
    const link = URL.createObjectURL(file)
    setUrl(link)
    return () => URL.revokeObjectURL(link)
  }, [file])
  return <div className="p-6 space-y-5">
    <h3 className={`inline-block rounded-lg px-3 py-2 font-semibold ${colors[result.verdict]}`}>{result.verdict}</h3>
    <Comparison claim={claim} evidence={result.evidence} href={url}/>
  </div>
}

function ThemeToggle() {
  const [dark, setDark] = useState(document.documentElement.dataset.theme === "dark")
  const label = dark ? "Switch to light mode" : "Switch to dark mode"

  function toggle() {
    const theme = dark ? "light" : "dark"
    document.documentElement.dataset.theme = theme
    setDark(!dark)
    try {
      localStorage.setItem("citeguard-theme", theme)
    } catch { /* The theme still applies for this visit. */ }
  }

  return <button type="button" className="theme-toggle" onClick={toggle} aria-label={label} title={label}>
    {dark ? <Sun size={19}/> : <Moon size={19}/>}
  </button>
}

function App() {
  const [route, setRoute] = useState(window.location.hash)
  const manual = route === "#/claim"
  useEffect(() => {
    function navigate() {
      setRoute(window.location.hash)
      window.scrollTo(0, 0)
    }
    window.addEventListener("hashchange", navigate)
    return () => window.removeEventListener("hashchange", navigate)
  }, [])
  useEffect(() => {
    const title = manual ? "Single claim" : route === "#/report" ? "Citation report" : "Paper scanner"
    document.title = title + " · CiteGuard"
  }, [manual, route])
  const [claim, setClaim] = useState("")
  const [file, setFile] = useState<File | null>(null)
  const [result, setResult] = useState<Result | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const [history, setHistory] = useState<Check[]>([])
  const [dragging, setDragging] = useState(false)
  const help = useRef<HTMLDialogElement>(null)
  const recent = useRef<HTMLDialogElement>(null)
  const output = useRef<HTMLElement>(null)

  function selectFile(next: File | null) {
    if (busy) return
    setResult(null)
    setError("")
    setFile(next)
    if (next && (!next.name.toLowerCase().endsWith(".pdf") || next.size >= 20 * 1024 ** 2)) {
      setError("Choose a PDF smaller than 20 MB.")
      setFile(null)
    }
  }

  async function verify(event: FormEvent) {
    event.preventDefault()
    if (busy) return
    if (!claim.trim() || !file) {
      setError("Enter a claim and attach the cited PDF.")
      return
    }
    setBusy(true)
    setResult(null)
    setError("")
    const body = new FormData()
    body.set("claim", claim.trim())
    body.set("source", file)
    try {
      const response = await fetch("/api/verify", { method: "POST", body })
      const data = await response.json()
      if (!response.ok) {
        setError(data.error || "Verification failed. Please try again.")
        return
      }
      setResult(data)
      setHistory(previous => [{ claim, file, result: data }, ...previous].slice(0, 5))
      if (window.innerWidth < 1024) output.current?.scrollIntoView({ behavior: "smooth" })
    } catch {
      setError("Could not reach the verifier. Check that Flask is running and try again.")
    } finally {
      setBusy(false)
    }
  }

  return <>
    <header className="masthead">
      <div className="shell flex h-[74px] items-center justify-between">
        <div className="flex items-center gap-2 text-[23px] font-bold tracking-tight">
          <ShieldCheck size={33} className="text-indigo-600"/>CiteGuard
        </div>
        <nav className="flex gap-5 sm:gap-8 text-sm font-medium text-slate-200">
          <button onClick={() => { window.location.hash = manual ? "/" : "/claim" }}>{manual ? "Scan paper" : "Single claim"}</button>
          {manual && <button aria-label="History" disabled={busy} onClick={() => recent.current?.showModal()}><History size={18}/><span className="hidden sm:inline">History</span></button>}
          <button aria-label="How it works" onClick={() => help.current?.showModal()}><CircleHelp size={18}/><span className="hidden sm:inline">How it works</span></button>
          <ThemeToggle/>
        </nav>
      </div>
    </header>
    <div hidden={manual}><Manuscript showingReport={route === "#/report"}/></div>
    <main hidden={!manual} className="shell py-9 sm:py-12">
      <h1 className="text-3xl sm:text-[36px] font-bold tracking-[-0.04em]">Citation verifier</h1>
      <p className="mt-3 mb-8 text-slate-600">Check whether a research paper supports your claim.</p>
      <div className="grid lg:grid-cols-2 gap-6 items-start">
        <form className="panel" onSubmit={verify}>
          <div className="bar">
            <h2><FileText/>Claim and source</h2>
            <button type="button" className="text-sm text-slate-600 hover:text-indigo-700" disabled={busy}
              onClick={() => { setClaim(""); selectFile(null) }}><RotateCcw size={15}/>Reset</button>
          </div>
          <fieldset className="p-5 sm:p-7 space-y-6" disabled={busy}>
            <div>
              <div className="flex justify-between items-center mb-2">
                <label htmlFor="claim">Research claim</label>
                <span className="text-xs text-slate-500">{claim.length} / 1,000</span>
              </div>
              <textarea id="claim" maxLength={1000} value={claim}
                onChange={event => { setClaim(event.target.value); setResult(null); setError("") }}
                placeholder="Paste a statement from your manuscript…"
                className="block w-full h-32 rounded-xl border border-slate-300 p-4 text-[15px] placeholder:text-slate-500 focus:outline-indigo-500"/>
            </div>
            <div>
              <label htmlFor="paper">Cited paper</label>
              {file ? <div className="mt-2 flex items-center gap-3 bg-indigo-50 p-4 rounded-xl">
                <FileText className="text-indigo-600 shrink-0"/><span className="truncate text-sm">{file.name}</span>
                <button type="button" className="ml-auto" aria-label="Remove PDF" onClick={() => selectFile(null)}><X size={18}/></button>
              </div> :
              <div className={`relative mt-2 grid justify-items-center rounded-xl border-2 border-dashed py-6 text-sm focus-within:ring-2 ring-indigo-500 ${dragging ? "bg-indigo-100 border-indigo-500" : "bg-[#fafaff] border-indigo-200 hover:border-indigo-400"}`}
                onDragOver={event => { event.preventDefault(); setDragging(true) }}
                onDragLeave={() => setDragging(false)}
                onDrop={event => { event.preventDefault(); setDragging(false); selectFile(event.dataTransfer.files[0] ?? null) }}>
                <UploadCloud className="text-indigo-600 mb-3" size={29}/>
                <span>Drop PDF here or <strong className="text-indigo-700 font-semibold">browse files</strong></span>
                <span className="text-xs mt-1 text-slate-500">Text-based PDF · Under 20 MB</span>
                <input id="paper" type="file" accept=".pdf,application/pdf" className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                  onChange={event => selectFile(event.target.files?.[0] ?? null)}/>
              </div>}
            </div>
            {error && <p role="alert" className="text-sm text-rose-700">{error}</p>}
            <button className="bg-indigo-600 text-white w-full rounded-xl py-3.5 font-semibold hover:bg-indigo-700">
              {busy ? <><LoaderCircle className="animate-spin" size={20}/>Verifying…</> : <><ScanSearch size={20}/>Verify claim</>}
            </button>
          </fieldset>
        </form>
        <section className="panel flex flex-col lg:min-h-[548px]" ref={output} aria-live="polite">
          <div className="bar"><h2><Quote/>Verification results</h2></div>
          {result && file ? <Evidence result={result} file={file} claim={claim}/> :
            <div className="grid flex-1 justify-items-center content-center text-center px-6 py-14">
              <div className="illustration" aria-hidden="true">
                <div className="paper"><Quote size={22} fill="currentColor"/><i/><i/><i/></div>
                <Search className={busy ? "animate-pulse" : ""} size={67} strokeWidth={2.6}/>
              </div>
              <h3 className="text-lg font-semibold mt-6">{busy ? "Checking your claim…" : "Ready to verify"}</h3>
              <p className="max-w-72 mt-2 text-sm leading-6 text-slate-500">{busy ? "The first check can take longer while the models load." : "Your verdict, evidence excerpts, and page references will appear here."}</p>
            </div>}
        </section>
      </div>
      <p className="mt-6 flex justify-center items-center gap-2 text-xs text-slate-500"><LockKeyhole size={14}/>CiteGuard processes your PDF on the server and caches recent papers in memory.</p>
    </main>
    <dialog ref={help} className="help-dialog" aria-labelledby="help-title">
      <div className="bar">
        <h2 id="help-title">How it works</h2>
        <button aria-label="Close" onClick={() => help.current?.close()}><X/></button>
      </div>
      <HowItWorks manual={manual}/>
    </dialog>
    <dialog ref={recent}>
      <div className="bar"><h2>Recent checks</h2><button aria-label="Close" onClick={() => recent.current?.close()}><X/></button></div>
      <div className="p-6 text-sm space-y-3">
        <p>{history.length ? "Last five checks in this tab. Refreshing clears the list." : "Your completed checks will appear here until you refresh."}</p>
        {history.map((check, index) => <button key={index} className="w-full flex-col items-start! text-left rounded-lg p-3 bg-slate-50 hover:bg-indigo-50" onClick={() => {
          setClaim(check.claim)
          setFile(check.file)
          setResult(check.result)
          setError("")
          recent.current?.close()
        }}>
          <strong>{check.result.verdict}</strong><span className="line-clamp-2 wrap-anywhere">{check.claim}</span>
          <span className="text-xs truncate max-w-full">{check.file.name}</span>
        </button>)}
      </div>
    </dialog>
  </>
}

createRoot(document.getElementById("root")!).render(<App/>)
