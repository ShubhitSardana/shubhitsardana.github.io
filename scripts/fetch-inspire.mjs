#!/usr/bin/env node
/* ==========================================================================
   INSPIRE-HEP Automated Sync (Zero Dependencies, Node 18+)
   Usage:
     node scripts/fetch-inspire.mjs
     node scripts/fetch-inspire.mjs --force
   ========================================================================== */

import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_PATH = path.resolve(__dirname, "../data/publications.json");
const API_BASE = "https://inspirehep.net/api/literature";
const DEFAULT_AUTHOR_ID = "2825517";
const DEFAULT_QUERY = `authors.recid:${DEFAULT_AUTHOR_ID}`;

const FORCE_WRITE = process.argv.includes("--force");

async function readExisting() {
  try {
    return JSON.parse(await readFile(DATA_PATH, "utf8"));
  } catch {
    return null;
  }
}

function computeHIndex(citationCounts) {
  const sorted = [...citationCounts].sort((a, b) => b - a);
  let h = 0;
  for (let i = 0; i < sorted.length; i += 1) {
    if (sorted[i] >= i + 1) h = i + 1;
    else break;
  }
  return h;
}

function formatAuthorName(fullName = "") {
  if (!fullName.includes(",")) return fullName.trim();
  const [last, first] = fullName.split(",").map((p) => p.trim());
  return `${first} ${last}`.trim();
}

function detectRole(authors = [], collaborations = []) {
  const idx = authors.findIndex((name) => /sardana/i.test(name));
  if (idx === 0) return "1st Author";
  if (idx === 1) return "2nd Author";
  if (idx === 2) return "3rd Author";

  const collab = collaborations[0]?.value || "";
  if (/inpta/i.test(collab)) return "InPTA Collaboration";
  if (/epta/i.test(collab)) return "EPTA Collaboration";
  if (/ipta/i.test(collab)) return "IPTA Collaboration";
  if (collab) return `${collab} Collaboration`;
  return "";
}

function formatJournal(pubInfo = []) {
  const primary = pubInfo.find((entry) => entry.journal_title && entry.material !== "erratum") || pubInfo[0];
  if (!primary) return "Preprint";
  if (!primary.journal_title) return primary.pubinfo_freetext || "Preprint";

  const parts = [primary.journal_title.replace(/\.(?=[A-Za-z])/g, ". ")];
  if (primary.journal_volume) parts.push(primary.journal_volume);
  if (primary.year) parts.push(`(${primary.year})`);
  if (primary.artid || primary.page_start) {
    parts.push(primary.artid || primary.page_start);
  }
  return parts.filter(Boolean).join(" ") || "Preprint";
}

function parseBibtexMap(rawBibtex) {
  const map = new Map();
  if (!rawBibtex) return map;

  rawBibtex
    .trim()
    .split(/\n(?=@\w+\{)/g)
    .map((entry) => entry.trim())
    .filter(Boolean)
    .forEach((entry) => {
      const match = entry.match(/^@\w+\{([^,\s]+),/);
      if (match?.[1]) map.set(match[1], entry);
    });

  return map;
}

function buildFallbackBibtex(paper, texkey) {
  const key = texkey || `Sardana:${paper.year || "ref"}${paper.id}`;
  const lines = [
    `@article{${key},`,
    `  author = "${paper.authors.slice(0, 6).join(" and ")}",`,
    `  title = "{${paper.title}}",`,
  ];
  if (paper.arxiv) lines.push(`  eprint = "${paper.arxiv}",`, `  archivePrefix = "arXiv",`);
  if (paper.doi) lines.push(`  doi = "${paper.doi}",`);
  if (paper.year) lines.push(`  year = "${paper.year}"`);
  lines.push("}");
  return lines.join("\n");
}

function normalizeHit(hit, bibtexMap) {
  const m = hit.metadata || {};
  const title = m.titles?.[0]?.title?.trim() || "Untitled Publication";
  const authors = (m.authors || [])
    .map((a) => formatAuthorName(a.full_name))
    .filter(Boolean);

  const date = m.earliest_date || m.preprint_date || hit.created?.slice(0, 10) || "";
  const pubInfo = m.publication_info || [];
  const pubYear = pubInfo.find((entry) => entry.year && entry.material !== "erratum")?.year;
  const year = Number.parseInt(String(pubYear || date.slice(0, 4)), 10) || null;
  const arxiv = m.arxiv_eprints?.[0]?.value || "";
  const dois = m.dois || [];
  const doi = dois.find((d) => d.material === "publication")?.value || dois[0]?.value || "";
  const abstract = m.abstracts?.[0]?.value?.replace(/\s+/g, " ").trim() || "";
  const citations = Number(m.citation_count) || 0;
  const texkey = m.texkeys?.[0] || "";
  const role = detectRole(authors, m.collaborations || []);

  const paper = {
    id: String(hit.id),
    title,
    authors,
    year,
    date,
    journal: formatJournal(m.publication_info),
    role,
    arxiv,
    doi,
    inspireUrl: `https://inspirehep.net/literature/${hit.id}`,
    citations,
    abstract,
    bibtex: "",
  };

  paper.bibtex = (texkey && bibtexMap.get(texkey)) || buildFallbackBibtex(paper, texkey);
  return paper;
}

async function fetchInspire(query) {
  const params = new URLSearchParams({
    sort: "mostrecent",
    size: "250",
    q: query,
  });

  const url = `${API_BASE}?${params.toString()}`;
  const headers = { "User-Agent": "shubhitsardana.github.io-inspire-sync/3.0" };

  const [jsonRes, bibRes] = await Promise.all([
    fetch(url, { headers: { ...headers, Accept: "application/json" } }),
    fetch(url, { headers: { ...headers, Accept: "application/x-bibtex" } }),
  ]);

  if (!jsonRes.ok) {
    throw new Error(`INSPIRE-HEP JSON request failed: ${jsonRes.status} ${jsonRes.statusText}`);
  }

  const json = await jsonRes.json();
  const bibText = bibRes.ok ? await bibRes.text() : "";

  return {
    hits: json?.hits?.hits || [],
    bibtexMap: parseBibtexMap(bibText),
  };
}

async function main() {
  const existing = await readExisting();
  const query = (
    process.env.INSPIRE_QUERY ||
    existing?.meta?.authorQuery ||
    DEFAULT_QUERY
  ).trim();

  console.log(`Querying INSPIRE-HEP: "${query}"`);
  const { hits, bibtexMap } = await fetchInspire(query);

  if (!hits.length) {
    console.warn("INSPIRE-HEP returned 0 records; preserving existing data/publications.json.");
    return;
  }

  const papers = hits.map((hit) => normalizeHit(hit, bibtexMap));
  const counts = papers.map((p) => p.citations);
  const totalCitations = counts.reduce((sum, n) => sum + n, 0);
  const hIndex = computeHIndex(counts);

  const nextPayload = {
    meta: {
      source: "INSPIRE-HEP",
      authorId: existing?.meta?.authorId || DEFAULT_AUTHOR_ID,
      authorQuery: query,
      lastUpdated: new Date().toISOString(),
      paperCount: papers.length,
      totalCitations,
      hIndex,
    },
    papers,
  };

  const prevComparable = existing
    ? JSON.stringify({
        paperCount: existing.meta?.paperCount,
        totalCitations: existing.meta?.totalCitations,
        hIndex: existing.meta?.hIndex,
        papers: existing.papers,
      })
    : "";

  const nextComparable = JSON.stringify({
    paperCount: nextPayload.meta.paperCount,
    totalCitations: nextPayload.meta.totalCitations,
    hIndex: nextPayload.meta.hIndex,
    papers: nextPayload.papers,
  });

  if (!FORCE_WRITE && prevComparable === nextComparable) {
    console.log("No changes detected; skipping write.");
    return;
  }

  await writeFile(DATA_PATH, `${JSON.stringify(nextPayload, null, 2)}\n`, "utf8");
  console.log(
    `Updated data/publications.json (${papers.length} papers, ${totalCitations} citations, h-index ${hIndex}).`
  );
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});