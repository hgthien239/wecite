import { NextRequest, NextResponse } from "next/server";
import { load } from "cheerio";
import { isIP } from "node:net";
import { lookup } from "node:dns/promises";
import type { MetadataResult, ReferenceType, Person } from "@/types";

export const runtime = "nodejs";
export const maxDuration = 20;

const CROSSREF = "https://api.crossref.org/works";
const CROSSREF_MAILTO = process.env.CROSSREF_MAILTO?.trim();
const USER_AGENT = CROSSREF_MAILTO ? `WeCite/1.0 (mailto:${CROSSREF_MAILTO})` : "WeCite/1.0";

export async function POST(request: NextRequest) {
  try {
    const body = await request.json() as { value?: string };
    const value = String(body.value || "").trim();
    if (!value || value.length > 2000) return NextResponse.json({ error: "Hãy nhập DOI, ISBN hoặc đường dẫn hợp lệ." }, { status: 400 });

    const doi = normalizeDoi(value);
    if (doi) {
      const result = await lookupDoi(doi);
      if (result) return NextResponse.json(result);
      return NextResponse.json({ error: "Không tìm thấy DOI này. Bạn có thể nhập thông tin thủ công." }, { status: 404 });
    }

    const isbn = normalizeIsbn(value);
    if (isbn) {
      const result = await lookupIsbn(isbn);
      if (result) return NextResponse.json(result);
      return NextResponse.json({ error: "Không tìm thấy ISBN này. Bạn có thể nhập thông tin thủ công." }, { status: 404 });
    }

    const result = await lookupUrl(value);
    if (result) return NextResponse.json(result);
    return NextResponse.json({ error: "Không lấy được metadata từ trang này. Hãy thử DOI hoặc nhập thông tin thủ công." }, { status: 422 });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Không thể tra cứu tài liệu.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

function normalizeDoi(value: string): string | null {
  const candidate = value.replace(/^https?:\/\/(dx\.)?doi\.org\//i, "").replace(/^doi:\s*/i, "").trim();
  return /^10\.\d{4,9}\/\S+$/i.test(candidate) ? candidate.replace(/[.,;]+$/, "") : null;
}
function normalizeIsbn(value: string): string | null {
  const candidate = value.replace(/^(isbn(?:-1[03])?:?\s*)/i, "").replace(/[\s-]/g, "").toUpperCase();
  return /^(?:\d{9}[\dX]|\d{13})$/.test(candidate) ? candidate : null;
}

async function lookupDoi(doi: string): Promise<MetadataResult | null> {
  const url = `${CROSSREF}/${encodeURIComponent(doi)}`;
  const response = await fetch(url, { headers: { "User-Agent": USER_AGENT }, signal: AbortSignal.timeout(12000), next: { revalidate: 3600 } });
  if (!response.ok) return null;
  const payload = await response.json() as { message?: Record<string, unknown> };
  const data = payload.message;
  if (!data) return null;
  const title = first(data.title) || "Untitled publication";
  const authors = Array.isArray(data.author) ? (data.author as Record<string, string>[]).map((author) => ({ family: author.family || "", given: author.given || "" })) : [];
  const date = getDate(data.published as Record<string, unknown> | undefined) || getDate(data["published-print"] as Record<string, unknown> | undefined) || getDate(data.created as Record<string, unknown> | undefined);
  const type = crossrefType(String(data.type || ""));
  return {
    source: "Crossref",
    reference: {
      type, title, authors, year: date.year, month: date.month, day: date.day,
      containerTitle: first(data["container-title"]), publisher: stringValue(data.publisher),
      volume: stringValue(data.volume), issue: stringValue(data.issue), pages: stringValue(data.page),
      DOI: String(data.DOI || doi), URL: String(data.URL || `https://doi.org/${doi}`),
      language: stringValue(data.language), abstract: stripTags(stringValue(data.abstract))
    }
  };
}

async function lookupIsbn(isbn: string): Promise<MetadataResult | null> {
  const google = await fetch(`https://www.googleapis.com/books/v1/volumes?q=isbn:${encodeURIComponent(isbn)}`, { signal: AbortSignal.timeout(10000), next: { revalidate: 3600 } });
  if (google.ok) {
    const payload = await google.json() as { items?: Array<{ volumeInfo?: Record<string, unknown> }> };
    const info = payload.items?.[0]?.volumeInfo;
    if (info) {
      const date = parseDate(String(info.publishedDate || ""));
      const authors = Array.isArray(info.authors) ? (info.authors as string[]).map(nameToPerson) : [];
      const ids = Array.isArray(info.industryIdentifiers) ? info.industryIdentifiers as Array<Record<string, string>> : [];
      const foundIsbn = ids.find((id) => id.identifier)?.identifier || isbn;
      return {
        source: "Google Books",
        reference: {
          type: "book", title: String(info.title || "Untitled book"), authors, year: date.year,
          month: date.month, day: date.day, containerTitle: "", publisher: String(info.publisher || ""),
          edition: String(info.contentVersion || ""), URL: String(info.infoLink || `https://books.google.com/books?vid=${foundIsbn}`),
          abstract: String(info.description || "")
        }
      };
    }
  }
  const open = await fetch(`https://openlibrary.org/search.json?isbn=${encodeURIComponent(isbn)}`, { signal: AbortSignal.timeout(10000), next: { revalidate: 3600 } });
  if (!open.ok) return null;
  const data = await open.json() as { docs?: Array<Record<string, unknown>> };
  const book = data.docs?.[0];
  if (!book) return null;
  const date = parseDate(String(book.first_publish_year || ""));
  const authors = Array.isArray(book.author_name) ? (book.author_name as string[]).map(nameToPerson) : [];
  return {
    source: "Open Library",
    reference: {
      type: "book", title: String(book.title || "Untitled book"), authors, year: date.year,
      publisher: Array.isArray(book.publisher) ? String(book.publisher[0] || "") : "",
      edition: Array.isArray(book.edition_name) ? String(book.edition_name[0] || "") : "",
      URL: `https://openlibrary.org${String(book.key || "")}`
    }
  };
}

async function lookupUrl(input: string): Promise<MetadataResult | null> {
  let target: URL;
  try { target = new URL(/^https?:\/\//i.test(input) ? input : `https://${input}`); }
  catch { throw new Error("Đường dẫn không hợp lệ."); }
  await assertPublicUrl(target);

  let response: Response | null = null;
  for (let redirects = 0; redirects < 4; redirects += 1) {
    response = await fetch(target, {
      headers: { "User-Agent": "Mozilla/5.0 (compatible; WeCite/1.0; +https://wecite.app)", Accept: "text/html,application/xhtml+xml" },
      redirect: "manual", signal: AbortSignal.timeout(12000)
    });
    if ([301, 302, 303, 307, 308].includes(response.status)) {
      const location = response.headers.get("location");
      if (!location) return null;
      target = new URL(location, target);
      await assertPublicUrl(target);
      continue;
    }
    break;
  }
  if (!response?.ok || !/text\/html|application\/xhtml\+xml/i.test(response.headers.get("content-type") || "")) return null;
  const contentLength = Number(response.headers.get("content-length") || 0);
  if (contentLength > 3_000_000) throw new Error("Trang quá lớn để phân tích tự động.");
  const html = await readLimitedText(response, 3_000_000);
  const $ = load(html);
  const meta = (selectors: string[]) => {
    for (const selector of selectors) {
      const value = $(selector).first().attr("content") || $(selector).first().text();
      if (value?.trim()) return value.trim();
    }
    return "";
  };
  const title = meta(['meta[name="citation_title"]', 'meta[name="DC.title"]', 'meta[property="og:title"]']) || $("title").first().text().trim();
  if (!title) return null;
  const authors: Person[] = [];
  const seen = new Set<string>();
  $("meta[name='citation_author'], meta[name='author'], meta[name='DC.creator']").each((_, element) => {
    const value = $(element).attr("content")?.trim();
    if (value && !seen.has(value)) { seen.add(value); authors.push(nameToPerson(value)); }
  });
  const dateString = meta(['meta[name="citation_publication_date"]', 'meta[name="citation_date"]', 'meta[property="article:published_time"]', 'meta[name="date"]', 'meta[name="DC.date"]']);
  const date = parseDate(dateString);
  const canonicalRaw = $('link[rel="canonical"]').attr("href") || meta(['meta[property="og:url"]']) || target.toString();
  const canonical = new URL(canonicalRaw, target).toString();
  const doi = meta(['meta[name="citation_doi"]', 'meta[name="DC.identifier"]']);
  const journal = meta(['meta[name="citation_journal_title"]', 'meta[name="prism.publicationName"]']);
  const publisher = meta(['meta[name="citation_publisher"]', 'meta[name="publisher"]', 'meta[name="DC.publisher"]']);
  const type: ReferenceType = journal ? "journal-article" : "webpage";
  const abstract = meta(['meta[name="description"]', 'meta[property="og:description"]', 'meta[name="DC.description"]']);
  return {
    source: "Trang web / metadata HTML",
    reference: {
      type, title, authors, year: date.year, month: date.month, day: date.day,
      containerTitle: journal || meta(['meta[property="og:site_name"]']), publisher,
      DOI: normalizeDoi(doi) || undefined, URL: canonical, abstract
    },
    warnings: authors.length === 0 ? ["Trang không công bố tác giả trong metadata; hãy kiểm tra và bổ sung thủ công."] : []
  };
}

async function assertPublicUrl(url: URL): Promise<void> {
  if (!["http:", "https:"].includes(url.protocol)) throw new Error("Chỉ hỗ trợ đường dẫn HTTP hoặc HTTPS.");
  if (url.username || url.password) throw new Error("Không hỗ trợ URL chứa thông tin đăng nhập.");
  const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local")) throw new Error("Không thể truy cập địa chỉ nội bộ.");
  if (isIP(host)) {
    if (isPrivateIp(host)) throw new Error("Không thể truy cập địa chỉ IP nội bộ.");
    return;
  }
  const addresses = await lookup(host, { all: true, verbatim: true });
  if (!addresses.length || addresses.some((entry) => isPrivateIp(entry.address))) throw new Error("Tên miền không trỏ đến máy chủ công khai.");
}
function isPrivateIp(ip: string): boolean {
  if (ip.includes(":")) {
    const normalized = ip.toLowerCase();
    if (normalized.startsWith("::ffff:")) return isPrivateIp(normalized.slice(7));
    return normalized === "::1" || normalized.startsWith("fc") || normalized.startsWith("fd") || normalized.startsWith("fe80:") || normalized === "::";
  }
  const parts = ip.split(".").map(Number);
  if (parts.length !== 4) return true;
  const [a, b] = parts;
  return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || a >= 224;
}
function first(value: unknown): string { return Array.isArray(value) ? String(value[0] || "") : ""; }
function stringValue(value: unknown): string { return value === undefined || value === null ? "" : String(value); }
function crossrefType(value: string): ReferenceType {
  if (value === "journal-article") return "journal-article";
  if (value === "book" || value === "monograph") return "book";
  if (value === "book-chapter" || value === "book-part") return "book-chapter";
  if (value === "proceedings-article") return "conference-paper";
  if (value === "posted-content" || value === "report") return "report";
  if (value === "dissertation") return "thesis";
  return "document";
}
function getDate(value?: Record<string, unknown>): { year?: string; month?: string; day?: string } {
  const dateParts = value?.["date-parts"] as number[][] | undefined;
  const parts = dateParts?.[0] || [];
  return { year: parts[0] ? String(parts[0]) : undefined, month: parts[1] ? String(parts[1]) : undefined, day: parts[2] ? String(parts[2]) : undefined };
}
function parseDate(value: string): { year?: string; month?: string; day?: string } {
  const match = value.match(/(\d{4})(?:[-/](\d{1,2}))?(?:[-/](\d{1,2}))?/);
  return match ? { year: match[1], month: match[2], day: match[3] } : {};
}
function nameToPerson(name: string): Person {
  if (name.includes(",")) { const [family, ...given] = name.split(","); return { family: family.trim(), given: given.join(",").trim() }; }
  const pieces = name.trim().split(/\s+/);
  return { family: pieces.pop() || name, given: pieces.join(" ") };
}
function stripTags(value: string): string { return value.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim(); }


async function readLimitedText(response: Response, maxBytes: number): Promise<string> {
  if (!response.body) return "";
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel();
        throw new Error("Trang quá lớn để phân tích tự động.");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const output = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) { output.set(chunk, offset); offset += chunk.byteLength; }
  return new TextDecoder().decode(output);
}
