import type { Reference } from "@/types";
import { STYLE_IDS } from "@/lib/citation-styles";

const styleLoads = new Map<string, Promise<void>>();
let runtimePromise: Promise<typeof import("@citation-js/core")> | null = null;
async function getCitationRuntime() {
  if (!runtimePromise) {
    runtimePromise = (async () => {
      const core = await import("@citation-js/core");
      await Promise.all([import("@citation-js/plugin-csl"), import("@citation-js/plugin-bibtex"), import("@citation-js/plugin-ris")]);
      return core;
    })();
  }
  return runtimePromise;
}
type CslItem = Record<string, unknown> & { id: string };

export function toCsl(reference: Reference): CslItem {
  const item: CslItem = { id: reference.id, type: mapType(reference.type), title: reference.title || "Untitled source" };
  if (reference.authors?.length) {
    item.author = reference.authors.filter((person) => person.family || person.given || person.literal)
      .map((person) => person.literal ? { literal: person.literal } : { family: person.family || "", given: person.given || "" });
  }
  if (reference.year) {
    const date = [Number(reference.year), reference.month ? Number(reference.month) : undefined, reference.day ? Number(reference.day) : undefined]
      .filter((value): value is number => value !== undefined && Number.isFinite(value));
    item.issued = { "date-parts": [date] };
  }
  if (reference.containerTitle) item["container-title"] = reference.containerTitle;
  if (reference.publisher) item.publisher = reference.publisher;
  if (reference.publisherPlace) item["publisher-place"] = reference.publisherPlace;
  if (reference.volume) item.volume = reference.volume;
  if (reference.issue) item.issue = reference.issue;
  if (reference.pages) item.page = reference.pages;
  if (reference.edition) item.edition = reference.edition;
  if (reference.DOI) item.DOI = reference.DOI;
  if (reference.URL) item.URL = reference.URL;
  if (reference.accessed) item.accessed = { "date-parts": [reference.accessed.split("-").map(Number)] };
  if (reference.abstract) item.abstract = reference.abstract;
  if (reference.language) item.language = reference.language;
  return item;
}

function mapType(type: Reference["type"]): string {
  const types: Record<Reference["type"], string> = {
    "journal-article": "article-journal", book: "book", "book-chapter": "chapter",
    website: "webpage", webpage: "webpage", report: "report", thesis: "thesis",
    "conference-paper": "paper-conference", "newspaper-article": "article-newspaper",
    dataset: "dataset", software: "software", document: "document"
  };
  return types[type] || "article";
}

async function ensureStyle(style: string): Promise<void> {
  if (!STYLE_IDS.has(style)) throw new Error("Citation style is not supported.");
  const { plugins } = await getCitationRuntime();
  const registry = plugins.config.get("@csl") as unknown as {
    styles: { has: (key: string) => boolean; add: (key: string, xml: string) => void };
  };
  if (registry.styles.has(style)) return;
  let loading = styleLoads.get(style);
  if (!loading) {
    loading = (async () => {
      const response = await fetch(`/api/styles?name=${encodeURIComponent(style)}`);
      if (!response.ok) throw new Error("Không tải được mẫu CSL.");
      const xml = await response.text();
      if (!xml.includes("<style")) throw new Error("Tệp CSL không hợp lệ.");
      registry.styles.add(style, xml);
    })();
    styleLoads.set(style, loading);
  }
  await loading;
}

export async function formatReference(reference: Reference, style: string): Promise<string> {
  try {
    await ensureStyle(style);
    const { Cite } = await getCitationRuntime();
    const cite = new Cite([toCsl(reference)]);
    return String(cite.format("bibliography", { format: "text", style, lang: "en-US", nosort: true })).trim();
  } catch {
    return fallbackFormat(reference, style);
  }
}

export async function formatBibliography(references: Reference[], style: string): Promise<string[]> {
  if (!references.length) return [];
  try {
    await ensureStyle(style);
    const { Cite } = await getCitationRuntime();
    const cite = new Cite(references.map(toCsl));
    const rendered = String(cite.format("bibliography", { format: "html", style, lang: "en-US", nosort: true }));
    const parsed = new DOMParser().parseFromString(rendered, "text/html");
    const entries = Array.from(parsed.querySelectorAll(".csl-entry"))
      .map((entry) => (entry.textContent || "").replace(/\s+/g, " ").replace(/^\s*\[?\d+\]?[.)]\s*/, "").trim())
      .filter(Boolean);
    if (entries.length === references.length) return entries;
    return references.map((reference) => fallbackFormat(reference, style));
  } catch {
    return references.map((reference) => fallbackFormat(reference, style));
  }
}

export function formatInText(reference: Reference, style: string, index = 0): string {
  const author = reference.authors?.[0]?.family || reference.authors?.[0]?.literal || "Unknown";
  const year = reference.year || "n.d.";
  if (["ieee", "vancouver", "nature", "american-medical-association"].includes(style)) return `[${index + 1}]`;
  if (style === "modern-language-association") return `(${author} ${reference.pages || ""})`.replace(/\s+\)/, ")");
  return `(${author}, ${year})`;
}

export function fallbackFormat(reference: Reference, style: string): string {
  const authors = reference.authors?.length
    ? reference.authors.map((person) => person.literal || [person.family, person.given].filter(Boolean).join(", ")).join(", ")
    : "Unknown author";
  const year = reference.year || "n.d.";
  const title = reference.title || "Untitled source";
  const source = reference.containerTitle ? ` ${reference.containerTitle}` : "";
  const volume = reference.volume ? `, ${reference.volume}` : "";
  const issue = reference.issue ? `(${reference.issue})` : "";
  const pages = reference.pages ? `, ${reference.pages}` : "";
  const doi = reference.DOI ? ` https://doi.org/${reference.DOI.replace(/^https?:\/\/(dx\.)?doi\.org\//i, "")}` : "";
  const url = reference.URL ? ` ${reference.URL}` : "";
  if (["ieee", "vancouver", "nature", "american-medical-association"].includes(style)) {
    return `${authors}. ${title}.${source ? `${source}.` : ""} ${year}${volume}${issue}${pages}.${doi || url}`.replace(/\s+/g, " ").trim();
  }
  if (style === "modern-language-association") {
    return `${authors}. “${title}.”${source ? ` ${source},` : ""} ${year}${pages ? `, pp. ${reference.pages}` : ""}.${doi || url}`.trim();
  }
  if (style === "chicago-fullnote-bibliography") return `${authors}. “${title}.”${source ? ` ${source}.` : ""} ${year}.${doi || url}`.trim();
  return `${authors} (${year}). ${title}.${source ? ` ${source}.` : ""}${volume}${issue}${pages}.${doi || url}`.replace(/\s+/g, " ").trim();
}

export function toRis(reference: Reference): string {
  const lines = [`TY  - ${risType(reference.type)}`, `TI  - ${clean(reference.title)}`];
  reference.authors?.forEach((person) => lines.push(`AU  - ${clean(person.literal || `${person.family || ""}, ${person.given || ""}`)}`));
  if (reference.year) lines.push(`PY  - ${reference.year}`);
  if (reference.containerTitle) lines.push(`JO  - ${clean(reference.containerTitle)}`);
  if (reference.publisher) lines.push(`PB  - ${clean(reference.publisher)}`);
  if (reference.volume) lines.push(`VL  - ${reference.volume}`);
  if (reference.issue) lines.push(`IS  - ${reference.issue}`);
  if (reference.pages) {
    const [start, end] = reference.pages.split(/[-–]/);
    if (start) lines.push(`SP  - ${start}`);
    if (end) lines.push(`EP  - ${end}`);
  }
  if (reference.DOI) lines.push(`DO  - ${reference.DOI}`);
  if (reference.URL) lines.push(`UR  - ${reference.URL}`);
  return [...lines, "ER  - ", ""].join("\n");
}

export function toBibtex(reference: Reference): string {
  const key = `${slug(reference.authors?.[0]?.family || "source")}${reference.year || "nd"}${slug(reference.title).slice(0, 12)}`;
  const fields: [string, string][] = [["title", reference.title]];
  if (reference.authors?.length) fields.push(["author", reference.authors.map((person) => person.literal || [person.given, person.family].filter(Boolean).join(" ")).join(" and ")]);
  if (reference.year) fields.push(["year", reference.year]);
  if (reference.containerTitle) fields.push(["journal", reference.containerTitle]);
  if (reference.publisher) fields.push(["publisher", reference.publisher]);
  if (reference.volume) fields.push(["volume", reference.volume]);
  if (reference.issue) fields.push(["number", reference.issue]);
  if (reference.pages) fields.push(["pages", reference.pages]);
  if (reference.DOI) fields.push(["doi", reference.DOI]);
  if (reference.URL) fields.push(["url", reference.URL]);
  const entry = reference.type === "book" ? "book" : reference.type === "thesis" ? "thesis" : reference.type === "journal-article" ? "article" : "misc";
  return `@${entry}{${key},\n${fields.map(([field, value]) => `  ${field} = {${String(value).replace(/[{}]/g, "")}}`).join(",\n")}\n}`;
}

export function fromCsl(item: Record<string, unknown>): Omit<Reference, "id"> {
  const authors = Array.isArray(item.author) ? item.author.map((person) => {
    const p = person as Record<string, string>;
    return { given: p.given || "", family: p.family || "", literal: p.literal || "" };
  }) : [];
  const issued = item.issued as { "date-parts"?: number[][] } | undefined;
  const date = issued?.["date-parts"]?.[0] || [];
  const typeMap: Record<string, Reference["type"]> = {
    "article-journal": "journal-article", book: "book", chapter: "book-chapter", webpage: "webpage",
    report: "report", thesis: "thesis", "paper-conference": "conference-paper", "article-newspaper": "newspaper-article",
    dataset: "dataset", software: "software"
  };
  return {
    type: typeMap[String(item.type)] || "document", title: String(item.title || "Untitled source"), authors,
    year: date[0] ? String(date[0]) : "", month: date[1] ? String(date[1]) : "", day: date[2] ? String(date[2]) : "",
    containerTitle: String(item["container-title"] || ""), publisher: String(item.publisher || ""),
    publisherPlace: String(item["publisher-place"] || ""), volume: String(item.volume || ""),
    issue: String(item.issue || ""), pages: String(item.page || ""), edition: String(item.edition || ""),
    DOI: String(item.DOI || ""), URL: String(item.URL || ""), abstract: String(item.abstract || "")
  };
}

function risType(type: Reference["type"]): string {
  if (type === "journal-article") return "JOUR";
  if (type === "book") return "BOOK";
  if (type === "book-chapter") return "CHAP";
  if (type === "thesis") return "THES";
  if (type === "conference-paper") return "CPAPER";
  if (type === "report") return "RPRT";
  if (type === "webpage" || type === "website") return "ELEC";
  return "GEN";
}
function clean(value: string): string { return value.replace(/[\r\n]+/g, " ").trim(); }
function slug(value: string): string { return value.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]/g, ""); }
