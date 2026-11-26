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

export interface FormattedRun {
  text: string;
  italics?: boolean;
  bold?: boolean;
  underline?: boolean;
  superScript?: boolean;
  subScript?: boolean;
  smallCaps?: boolean;
}

export interface FormattedEntry {
  text: string;
  runs: FormattedRun[];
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

type RunStyle = Omit<FormattedRun, "text">;

function sameRunStyle(a: RunStyle, b: RunStyle): boolean {
  return (
    Boolean(a.italics) === Boolean(b.italics) &&
    Boolean(a.bold) === Boolean(b.bold) &&
    Boolean(a.underline) === Boolean(b.underline) &&
    Boolean(a.superScript) === Boolean(b.superScript) &&
    Boolean(a.subScript) === Boolean(b.subScript) &&
    Boolean(a.smallCaps) === Boolean(b.smallCaps)
  );
}

function applyElementStyle(el: Element, parentStyle: RunStyle): RunStyle {
  const next: RunStyle = { ...parentStyle };
  const tag = el.tagName.toLowerCase();
  if (tag === "i" || tag === "em" || tag === "cite") next.italics = true;
  if (tag === "b" || tag === "strong") next.bold = true;
  if (tag === "u") next.underline = true;
  if (tag === "sup") next.superScript = true;
  if (tag === "sub") next.subScript = true;

  const inlineStyle = el.getAttribute("style");
  if (inlineStyle) {
    if (/font-style\s*:\s*italic/i.test(inlineStyle)) next.italics = true;
    else if (/font-style\s*:\s*normal/i.test(inlineStyle)) next.italics = false;

    if (/font-weight\s*:\s*(bold|[6-9]00)/i.test(inlineStyle)) next.bold = true;
    else if (/font-weight\s*:\s*(normal|400)/i.test(inlineStyle)) next.bold = false;

    if (/text-decoration[^;]*underline/i.test(inlineStyle)) next.underline = true;
    if (/font-variant\s*:\s*small-caps/i.test(inlineStyle)) next.smallCaps = true;
  }
  return next;
}

function extractEntryRuns(entryEl: Element): FormattedEntry | null {
  const rightInline = entryEl.querySelector(".csl-right-inline");
  const root: Element = rightInline || entryEl;
  const rawRuns: FormattedRun[] = [];

  function walk(node: Node, style: RunStyle) {
    if (node.nodeType === Node.TEXT_NODE) {
      const value = (node.textContent || "").replace(/\s+/g, " ");
      if (!value) return;
      const last = rawRuns[rawRuns.length - 1];
      if (last && sameRunStyle(last, style)) {
        last.text += value;
      } else {
        rawRuns.push({ text: value, ...style });
      }
      return;
    }
    if (node.nodeType === Node.ELEMENT_NODE) {
      const el = node as Element;
      if (el.classList.contains("csl-left-margin")) return;
      const nextStyle = applyElementStyle(el, style);
      el.childNodes.forEach((child) => walk(child, nextStyle));
    }
  }

  walk(root, {});

  while (rawRuns.length && !rawRuns[0].text.trim()) rawRuns.shift();
  if (rawRuns.length) {
    rawRuns[0].text = rawRuns[0].text.replace(/^\s+/, "");
    if (!rightInline) {
      rawRuns[0].text = rawRuns[0].text.replace(/^\s*\[?\d+\]?[.)]\s*/, "");
    }
  }
  while (rawRuns.length && !rawRuns[0].text) rawRuns.shift();
  while (rawRuns.length && !rawRuns[rawRuns.length - 1].text.trim()) rawRuns.pop();
  if (rawRuns.length) {
    rawRuns[rawRuns.length - 1].text = rawRuns[rawRuns.length - 1].text.replace(/\s+$/, "");
  }

  const text = rawRuns.map((run) => run.text).join("").trim();
  if (!text) return null;
  return { text, runs: rawRuns };
}

export async function formatBibliography(references: Reference[], style: string): Promise<FormattedEntry[]> {
  if (!references.length) return [];
  try {
    await ensureStyle(style);
    const { Cite } = await getCitationRuntime();
    const cite = new Cite(references.map(toCsl));
    const rendered = String(cite.format("bibliography", { format: "html", style, lang: "en-US", nosort: true }));
    const parsed = new DOMParser().parseFromString(rendered, "text/html");
    const entries = Array.from(parsed.querySelectorAll(".csl-entry"))
      .map(extractEntryRuns)
      .filter((entry): entry is FormattedEntry => entry !== null);
    if (entries.length === references.length) return entries;
    return references.map((reference) => fallbackFormatEntry(reference, style));
  } catch {
    return references.map((reference) => fallbackFormatEntry(reference, style));
  }
}

export function formatInText(reference: Reference, style: string, index = 0): string {
  const author = reference.authors?.[0]?.family || reference.authors?.[0]?.literal || "Unknown";
  const year = reference.year || "n.d.";
  if (["ieee", "vancouver", "nature", "american-medical-association"].includes(style)) return `[${index + 1}]`;
  if (style === "modern-language-association") return `(${author} ${reference.pages || ""})`.replace(/\s+\)/, ")");
  return `(${author}, ${year})`;
}

export function fallbackFormatEntry(reference: Reference, style: string): FormattedEntry {
  const authors = reference.authors?.length
    ? reference.authors.map((person) => person.literal || [person.family, person.given].filter(Boolean).join(", ")).join(", ")
    : "Unknown author";
  const year = reference.year || "n.d.";
  const title = reference.title || "Untitled source";
  const hasContainer = Boolean(reference.containerTitle);
  const volume = reference.volume ? `, ${reference.volume}` : "";
  const issue = reference.issue ? `(${reference.issue})` : "";
  const pages = reference.pages ? `, ${reference.pages}` : "";
  const doi = reference.DOI ? ` https://doi.org/${reference.DOI.replace(/^https?:\/\/(dx\.)?doi\.org\//i, "")}` : "";
  const url = reference.URL ? ` ${reference.URL}` : "";
  const link = doi || url;

  const runs: FormattedRun[] = [];
  const push = (text: string, italics = false) => {
    if (!text) return;
    const last = runs[runs.length - 1];
    if (last && Boolean(last.italics) === italics) {
      last.text += text;
    } else {
      runs.push(italics ? { text, italics: true } : { text });
    }
  };

  if (["ieee", "vancouver", "nature", "american-medical-association"].includes(style)) {
    push(`${authors}. `);
    push(hasContainer ? `${title}.` : title, !hasContainer);
    if (hasContainer) {
      push(" ");
      push(reference.containerTitle!, true);
      push(".");
    } else {
      push(".");
    }
    push(` ${year}${volume}${issue}${pages}.${link}`.replace(/\s+/g, " "));
  } else if (style === "modern-language-association") {
    push(`${authors}. `);
    if (hasContainer) {
      push(`“${title}.” `);
      push(reference.containerTitle!, true);
      push(`, ${year}${pages ? `, pp. ${reference.pages}` : ""}.${link}`);
    } else {
      push(title, true);
      push(`. ${year}${pages ? `, pp. ${reference.pages}` : ""}.${link}`);
    }
  } else if (style === "chicago-fullnote-bibliography") {
    push(`${authors}. `);
    if (hasContainer) {
      push(`“${title}.” `);
      push(reference.containerTitle!, true);
      push(`. ${year}.${link}`);
    } else {
      push(title, true);
      push(`. ${year}.${link}`);
    }
  } else {
    push(`${authors} (${year}). `);
    if (hasContainer) {
      push(`${title}. `);
      push(reference.containerTitle!, true);
      if (reference.volume) {
        push(", ");
        push(reference.volume, true);
      }
      push(`${issue}${pages}.${link}`);
    } else {
      push(title, true);
      push(`.${volume}${issue}${pages}.${link}`);
    }
  }

  const text = runs.map((run) => run.text).join("").replace(/\s+/g, " ").trim();
  return { text, runs };
}

export function fallbackFormat(reference: Reference, style: string): string {
  return fallbackFormatEntry(reference, style).text;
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
