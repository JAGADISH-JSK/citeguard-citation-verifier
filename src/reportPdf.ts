import pdfMake from "pdfmake/build/pdfmake"
import fonts from "pdfmake/build/vfs_fonts"
import type { Content, TDocumentDefinitions } from "pdfmake/interfaces"
import type { Report } from "./Report"
import { highlightParts } from "./highlight"

pdfMake.addVirtualFileSystem(fonts)

const muted = "#526277"
const ink = "#152338"
const colors: Record<string, string> = {
  Supported: "#096548",
  Contradicted: "#ae2743",
  "Insufficient evidence": "#915004",
  "Conflicting evidence": "#6f40ad",
}

function marked(text: string, other: string) {
  return highlightParts(text, other).map(part => part.shared
    ? { text: part.text, background: "#ccefff", color: "#094870" }
    : part.text)
}

export function reportDocument(report: Report): TDocumentDefinitions {
  const totals = new Map<string, number>()
  for (const row of report.rows) totals.set(row.verdict, (totals.get(row.verdict) ?? 0) + 1)
  const content: Content[] = [
    { text: "Citation report", bold: true, fontSize: 25 },
    { text: report.filename, fontSize: 13, margin: [0, 3, 0, 6] },
    { text: `${report.pages} manuscript pages   /   ${report.rows.length} citation checks   /   ${report.blank} pages without text`, color: muted },
    { text: Array.from(totals, ([label, count]) => ({
      text: `${label}  ${count}     `, color: colors[label] ?? muted, bold: true,
    })), margin: [0, 10, 0, 6] },
    { text: [
      { text: "Sky blue", background: "#ccefff" },
      " marks words shared by the claim and evidence. Cosine similarity measures relatedness from −1 to 1. The model score indicates confidence in the passage label.",
    ], color: muted, fontSize: 9, margin: [0, 0, 0, 7] },
  ]
  if (!report.rows.length) content.push("No inline citations detected.")

  report.rows.forEach((row, index) => {
    const evidence = row.evidence ?? []
    const passages = evidence.map(item => item.passage.text).join(" ")
    const marker = /^\d+$/.test(row.key) ? `[${row.key}]` : row.marker
    content.push(
      { text: `Check ${index + 1}   /   Manuscript p. ${row.page}   /   ${row.verdict}`,
        bold: true, fontSize: 12, color: colors[row.verdict] ?? ink,
        margin: [0, 13, 0, 5], headlineLevel: 1 },
      { text: marked(row.sentence, passages), fontSize: 11, margin: [0, 0, 0, 6] },
      { text: [
        { text: `Reference ${marker}   `, bold: true },
        row.reference || "No unique bibliography entry identified.",
      ], color: muted, fontSize: 9.5 },
    )
    if (row.source) content.push({ text: `Source   ${row.source}`, color: muted, fontSize: 9, margin: [0, 4, 0, 0] })
    if (!evidence.length) {
      content.push({ text: "No passage scores available.", italics: true, color: muted, margin: [0, 5, 0, 0] })
      return
    }
    content.push({ text: `${evidence[0].passages} passages indexed   /   ${evidence[0].candidates} reranked`,
      fontSize: 9, color: muted, margin: [0, 4, 0, 0] })
    for (const item of evidence) {
      content.push(
        { text: `Check ${index+1}   ·   Rank ${item.rank}   ·   Source p. ${item.passage.page}   ·   Similarity ${item.similarity.toFixed(2)}   ·   ${item.label} ${Math.round(item.score*100)}%`,
          bold: true, fontSize: 9, color: "#1b5374", margin: [0, 10, 0, 3], headlineLevel: 2 },
        { text: marked(item.passage.text, row.sentence), margin: [0, 0, 0, 4] },
      )
    }
  })
  return {
    info: { title: `Citation report — ${report.filename}`, author: "CiteGuard" },
    pageSize: "A4", pageMargins: [42, 56, 42, 52],
    defaultStyle: { fontSize: 10, lineHeight: 1.25, color: ink },
    header: { text: "CiteGuard", bold: true, color: muted, margin: [42, 22, 42, 0] },
    footer: (page, pages) => ({
      text: `Citation report     /     ${page} of ${pages}`, alignment: "right",
      fontSize: 9, color: muted, margin: [42, 16, 42, 0],
    }),
    pageBreakBefore: (node, queries) =>
      !!node.headlineLevel && queries.getFollowingNodesOnPage().length === 0,
    content,
  }
}

export async function downloadReport(report: Report) {
  const name = report.filename.replace(/\.pdf$/i, "").replace(/[<>:"/\\|?*]/g, "_")
  await pdfMake.createPdf(reportDocument(report)).download(`${name}-citation-report.pdf`)
}
