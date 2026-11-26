import { NextRequest, NextResponse } from "next/server";
import type { ReferenceType, Person, SearchResult } from "@/types";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const query = (request.nextUrl.searchParams.get("q") || "").trim();
  if (query.length < 3 || query.length > 300) return NextResponse.json({ error: "Nhập ít nhất 3 ký tự để tìm kiếm." }, { status: 400 });
  try {
    const url = new URL("https://api.crossref.org/works");
    url.searchParams.set("query.bibliographic", query);
    url.searchParams.set("rows", "10");
    url.searchParams.set("select", "DOI,title,author,published,container-title,publisher,volume,issue,page,type,URL,language");
    const response = await fetch(url, { headers: { "User-Agent": (process.env.CROSSREF_MAILTO?.trim() ? `WeCite/1.0 (mailto:${process.env.CROSSREF_MAILTO.trim()})` : "WeCite/1.0") }, signal: AbortSignal.timeout(12000), next: { revalidate: 1800 } });
    if (!response.ok) return NextResponse.json({ error: "Dịch vụ Crossref hiện không phản hồi." }, { status: 502 });
    const payload = await response.json() as { message?: { items?: Record<string, unknown>[] } };
    const results: SearchResult[] = (payload.message?.items || []).map((item) => {
      const authors = Array.isArray(item.author) ? (item.author as Record<string, string>[]).map((person): Person => ({ family: person.family || "", given: person.given || "" })) : [];
      const dateParts = ((item.published as Record<string, unknown> | undefined)?.["date-parts"] as number[][] | undefined)?.[0] || [];
      const type = crossrefType(String(item.type || ""));
      return {
        source: "Crossref",
        score: typeof item.score === "number" ? item.score : undefined,
        reference: {
          type, title: Array.isArray(item.title) ? String(item.title[0] || "Untitled publication") : "Untitled publication",
          authors, year: dateParts[0] ? String(dateParts[0]) : "",
          month: dateParts[1] ? String(dateParts[1]) : "", day: dateParts[2] ? String(dateParts[2]) : "",
          containerTitle: Array.isArray(item["container-title"]) ? String((item["container-title"] as unknown[])[0] || "") : "",
          publisher: String(item.publisher || ""), volume: String(item.volume || ""), issue: String(item.issue || ""),
          pages: String(item.page || ""), DOI: String(item.DOI || ""), URL: String(item.URL || "")
        }
      };
    });
    return NextResponse.json({ results });
  } catch {
    return NextResponse.json({ error: "Không thể tìm kiếm tài liệu lúc này." }, { status: 500 });
  }
}

function crossrefType(value: string): ReferenceType {
  if (value === "journal-article") return "journal-article";
  if (value === "book" || value === "monograph") return "book";
  if (value === "book-chapter" || value === "book-part") return "book-chapter";
  if (value === "proceedings-article") return "conference-paper";
  if (value === "posted-content" || value === "report") return "report";
  if (value === "dissertation") return "thesis";
  return "document";
}
