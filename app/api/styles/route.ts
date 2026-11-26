import { NextRequest, NextResponse } from "next/server";
import { STYLE_IDS } from "@/lib/citation-styles";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const name = request.nextUrl.searchParams.get("name") || "";
  if (!STYLE_IDS.has(name)) return NextResponse.json({ error: "Kiểu trích dẫn không hợp lệ." }, { status: 400 });
  if (["apa", "vancouver", "harvard1"].includes(name)) {
    return NextResponse.json({ error: "Kiểu trích dẫn này đã được tích hợp sẵn." }, { status: 404 });
  }
  try {
    const response = await fetch(`https://raw.githubusercontent.com/citation-style-language/styles/master/${name}.csl`, {
      headers: { "User-Agent": "WeCite/1.0 (CSL style loader)" },
      signal: AbortSignal.timeout(10000),
      next: { revalidate: 86400 }
    });
    if (!response.ok) return NextResponse.json({ error: "Không tìm thấy tệp CSL." }, { status: 404 });
    const xml = await response.text();
    if (xml.length > 1_000_000 || !xml.includes("<style")) return NextResponse.json({ error: "Tệp CSL không hợp lệ." }, { status: 502 });
    return new NextResponse(xml, { headers: { "Content-Type": "application/xml; charset=utf-8", "Cache-Control": "public, max-age=86400, stale-while-revalidate=604800" } });
  } catch {
    return NextResponse.json({ error: "Không thể tải kiểu trích dẫn lúc này." }, { status: 502 });
  }
}
