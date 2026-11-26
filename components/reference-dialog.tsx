"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import {
  AlertCircle,
  ArrowUpRight,
  BookMarked,
  Check,
  ChevronDown,
  FileSearch,
  Globe,
  LoaderCircle,
  Search,
  Sparkles,
  X,
} from "lucide-react";
import type {
  MetadataResult,
  Reference,
  ReferenceType,
  SearchResult,
} from "@/types";

type FormState = {
  type: ReferenceType;
  title: string;
  authorsText: string;
  year: string;
  month: string;
  day: string;
  containerTitle: string;
  publisher: string;
  publisherPlace: string;
  volume: string;
  issue: string;
  pages: string;
  edition: string;
  DOI: string;
  URL: string;
  accessed: string;
  abstract: string;
};

const emptyForm: FormState = {
  type: "journal-article",
  title: "",
  authorsText: "",
  year: "",
  month: "",
  day: "",
  containerTitle: "",
  publisher: "",
  publisherPlace: "",
  volume: "",
  issue: "",
  pages: "",
  edition: "",
  DOI: "",
  URL: "",
  accessed: "",
  abstract: "",
};

function toForm(reference?: Reference): FormState {
  if (!reference) return emptyForm;
  return {
    type: reference.type,
    title: reference.title || "",
    authorsText: (reference.authors || [])
      .map(
        (person) =>
          person.literal ||
          [person.given, person.family].filter(Boolean).join(" "),
      )
      .join("; "),
    year: reference.year || "",
    month: reference.month || "",
    day: reference.day || "",
    containerTitle: reference.containerTitle || "",
    publisher: reference.publisher || "",
    publisherPlace: reference.publisherPlace || "",
    volume: reference.volume || "",
    issue: reference.issue || "",
    pages: reference.pages || "",
    edition: reference.edition || "",
    DOI: reference.DOI || "",
    URL: reference.URL || "",
    accessed: reference.accessed || "",
    abstract: reference.abstract || "",
  };
}

function peopleFromText(input: string) {
  return input
    .split(/[;\n]+/)
    .map((raw) => raw.trim())
    .filter(Boolean)
    .map((name) => {
      if (name.includes(",")) {
        const [family, ...given] = name.split(",");
        return { family: family.trim(), given: given.join(",").trim() };
      }
      const parts = name.split(/\s+/);
      return { family: parts.pop() || name, given: parts.join(" ") };
    });
}

export function ReferenceDialog({
  open,
  onClose,
  onSave,
  initialReference,
}: {
  open: boolean;
  onClose: () => void;
  onSave: (
    reference: Omit<Reference, "id" | "createdAt" | "updatedAt">,
  ) => Promise<void>;
  initialReference?: Reference | null;
}) {
  const [tab, setTab] = useState<"lookup" | "search" | "manual">("lookup");
  const [form, setForm] = useState<FormState>(emptyForm);
  const [lookupValue, setLookupValue] = useState("");
  const [lookupLoading, setLookupLoading] = useState(false);
  const [searchValue, setSearchValue] = useState("");
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchResults, setSearchResults] = useState<SearchResult[]>([]);
  const [lookupSource, setLookupSource] = useState("");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const isEditing = Boolean(initialReference);

  useEffect(() => {
    if (!open) return;
    setForm(toForm(initialReference || undefined));
    setTab(initialReference ? "manual" : "lookup");
    setLookupValue("");
    setLookupSource("");
    setNotice("");
    setError("");
    setSearchValue("");
    setSearchResults([]);
  }, [open, initialReference]);

  const authorCount = useMemo(
    () => peopleFromText(form.authorsText).length,
    [form.authorsText],
  );
  if (!open) return null;

  function update<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  async function lookup() {
    if (!lookupValue.trim()) return;
    setLookupLoading(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/metadata", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ value: lookupValue.trim() }),
      });
      const payload = await response.json();
      if (!response.ok)
        throw new Error(payload.error || "Không thể tra cứu nguồn này.");
      applyMetadata(payload as MetadataResult);
      setTab("manual");
      setNotice(
        `Đã tìm metadata từ ${payload.source}. Hãy kiểm tra các trường trước khi thêm.`,
      );
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Lỗi tra cứu.");
    } finally {
      setLookupLoading(false);
    }
  }

  async function searchAcademic(event: FormEvent) {
    event.preventDefault();
    if (searchValue.trim().length < 3) return;
    setSearchLoading(true);
    setError("");
    try {
      const response = await fetch(
        `/api/search?q=${encodeURIComponent(searchValue.trim())}`,
      );
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "Không thể tìm kiếm.");
      setSearchResults(payload.results || []);
      if (!payload.results?.length)
        setNotice("Không tìm thấy kết quả phù hợp.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Lỗi tìm kiếm.");
    } finally {
      setSearchLoading(false);
    }
  }

  function applyMetadata(result: MetadataResult) {
    const reference = result.reference;
    setForm({
      ...emptyForm,
      type: reference.type || "document",
      title: reference.title || "",
      authorsText: (reference.authors || [])
        .map(
          (person) =>
            person.literal ||
            [person.given, person.family].filter(Boolean).join(" "),
        )
        .join("; "),
      year: reference.year || "",
      month: reference.month || "",
      day: reference.day || "",
      containerTitle: reference.containerTitle || "",
      publisher: reference.publisher || "",
      publisherPlace: reference.publisherPlace || "",
      volume: reference.volume || "",
      issue: reference.issue || "",
      pages: reference.pages || "",
      edition: reference.edition || "",
      DOI: reference.DOI || "",
      URL: reference.URL || "",
      accessed: reference.accessed || "",
      abstract: reference.abstract || "",
    });
    setLookupSource(result.source);
    setNotice(result.warnings?.join(" ") || "");
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!form.title.trim()) {
      setError("Hãy nhập tên tài liệu.");
      return;
    }
    setSaving(true);
    setError("");
    const value: Omit<Reference, "id" | "createdAt" | "updatedAt"> = {
      type: form.type,
      title: form.title.trim(),
      authors: peopleFromText(form.authorsText),
      year: form.year,
      month: form.month,
      day: form.day,
      containerTitle: form.containerTitle.trim(),
      publisher: form.publisher.trim(),
      publisherPlace: form.publisherPlace.trim(),
      volume: form.volume.trim(),
      issue: form.issue.trim(),
      pages: form.pages.trim(),
      edition: form.edition.trim(),
      DOI: form.DOI.trim(),
      URL: form.URL.trim(),
      accessed: form.accessed,
      abstract: form.abstract.trim(),
      source: lookupSource || "Nhập thủ công",
    };
    try {
      await onSave(value);
      onClose();
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Không thể lưu tài liệu.",
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        className="reference-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="reference-modal-title"
      >
        <div className="modal-topline">
          <div>
            <h2 id="reference-modal-title">
              {isEditing ? "Chỉnh sửa tài liệu" : "Thêm tài liệu tham khảo"}
            </h2>
          </div>
          <button className="icon-button" onClick={onClose} aria-label="Đóng">
            <X size={18} />
          </button>
        </div>
        {!isEditing && (
          <div className="dialog-tabs">
            <button
              className={tab === "lookup" ? "active" : ""}
              onClick={() => setTab("lookup")}
            >
              <Globe size={15} /> Thêm bằng link / DOI
            </button>
            <button
              className={tab === "search" ? "active" : ""}
              onClick={() => setTab("search")}
            >
              <FileSearch size={15} /> Tìm tài liệu học thuật
            </button>
            <button
              className={tab === "manual" ? "active" : ""}
              onClick={() => setTab("manual")}
            >
              <BookMarked size={15} /> Nhập thủ công
            </button>
          </div>
        )}

        {tab === "lookup" && !isEditing && (
          <div className="lookup-panel">
            <div className="lookup-intro">
              <div className="lookup-spark">
                <Sparkles size={18} />
              </div>
              <div>
                <h3>Để WeCite tìm thông tin giúp bạn</h3>
                <p>Dán DOI, ISBN hoặc URL bài báo, sách và trang web.</p>
              </div>
            </div>
            <div className="lookup-input-row">
              <input
                autoFocus
                value={lookupValue}
                onChange={(event) => setLookupValue(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") void lookup();
                }}
                placeholder="10.1038/... hoặc https://... hoặc ISBN"
              />
              <button
                className="primary-button"
                onClick={() => void lookup()}
                disabled={lookupLoading || !lookupValue.trim()}
              >
                {lookupLoading ? (
                  <LoaderCircle size={16} className="spin" />
                ) : (
                  <Search size={16} />
                )}{" "}
                Tra cứu
              </button>
            </div>
            <div className="lookup-hints">
              <span>DOI</span>
              <span>ISBN-10 / 13</span>
              <span>URL bài báo</span>
              <span>Website</span>
            </div>
          </div>
        )}

        {tab === "search" && !isEditing && (
          <div className="lookup-panel academic-search-panel">
            <div className="lookup-intro">
              <div className="lookup-spark">
                <Search size={18} />
              </div>
              <div>
                <h3>Tìm kiếm trong Crossref</h3>
                <p>Tìm bài báo, sách, kỷ yếu và các ấn phẩm có DOI.</p>
              </div>
            </div>
            <form className="lookup-input-row" onSubmit={searchAcademic}>
              <input
                autoFocus
                value={searchValue}
                onChange={(event) => setSearchValue(event.target.value)}
                placeholder="Tên bài báo, tác giả hoặc từ khóa…"
              />
              <button
                className="primary-button"
                disabled={searchLoading || searchValue.trim().length < 3}
              >
                {searchLoading ? (
                  <LoaderCircle size={16} className="spin" />
                ) : (
                  <Search size={16} />
                )}{" "}
                Tìm kiếm
              </button>
            </form>
            <div className="search-results-list">
              {searchResults.map((result, index) => (
                <button
                  key={`${result.reference.DOI || result.reference.title}-${index}`}
                  className="search-result"
                  onClick={() => {
                    applyMetadata(result);
                    setTab("manual");
                  }}
                >
                  <span className="result-type">
                    {result.reference.type.replaceAll("-", " ")}
                  </span>
                  <strong>{result.reference.title}</strong>
                  <span>
                    {result.reference.authors
                      .slice(0, 3)
                      .map((author) => author.family || author.literal)
                      .join(", ")}
                    {result.reference.year ? ` · ${result.reference.year}` : ""}
                  </span>
                  <span className="result-source">
                    {result.reference.containerTitle || "Crossref"}
                  </span>
                  <ArrowUpRight size={15} />
                </button>
              ))}
            </div>
          </div>
        )}

        {tab === "manual" && (
          <form className="reference-form" onSubmit={save}>
            {lookupSource && (
              <div className="source-pill">
                <Check size={13} /> Metadata từ {lookupSource}
              </div>
            )}
            <div className="form-grid">
              <label className="form-field span-2">
                <span>Loại tài liệu</span>
                <div className="select-wrap">
                  <select
                    value={form.type}
                    onChange={(event) =>
                      update("type", event.target.value as ReferenceType)
                    }
                  >
                    <option value="journal-article">Bài báo khoa học</option>
                    <option value="book">Sách</option>
                    <option value="book-chapter">Chương sách</option>
                    <option value="conference-paper">Bài hội thảo</option>
                    <option value="website">Trang web</option>
                    <option value="report">Báo cáo</option>
                    <option value="thesis">Luận văn / luận án</option>
                    <option value="newspaper-article">Bài báo / tạp chí</option>
                    <option value="dataset">Bộ dữ liệu</option>
                    <option value="software">Phần mềm</option>
                    <option value="document">Tài liệu khác</option>
                  </select>
                  <ChevronDown size={15} />
                </div>
              </label>
              <label className="form-field span-2">
                <span>
                  Tiêu đề <b>*</b>
                </span>
                <input
                  required
                  value={form.title}
                  onChange={(event) => update("title", event.target.value)}
                  placeholder="Tên bài viết hoặc tài liệu"
                />
              </label>
              <label className="form-field span-2">
                <span>
                  Tác giả <em>{authorCount ? `${authorCount} người` : ""}</em>
                </span>
                <input
                  value={form.authorsText}
                  onChange={(event) =>
                    update("authorsText", event.target.value)
                  }
                  placeholder="Nguyễn Văn A; Trần Thị B (ngăn cách bằng dấu chấm phẩy)"
                />
                <small>
                  Nhập theo thứ tự xuất hiện. Có thể ghi “Họ, Tên” để phân biệt
                  họ và tên.
                </small>
              </label>
              <label className="form-field">
                <span>Năm xuất bản</span>
                <input
                  inputMode="numeric"
                  value={form.year}
                  onChange={(event) => update("year", event.target.value)}
                  placeholder="2026"
                />
              </label>
              <label className="form-field">
                <span>Tháng / ngày</span>
                <div className="split-fields">
                  <input
                    inputMode="numeric"
                    value={form.month}
                    onChange={(event) => update("month", event.target.value)}
                    placeholder="Tháng"
                  />
                  <input
                    inputMode="numeric"
                    value={form.day}
                    onChange={(event) => update("day", event.target.value)}
                    placeholder="Ngày"
                  />
                </div>
              </label>
              <label className="form-field span-2">
                <span>Tạp chí / Website / Nguồn xuất bản</span>
                <input
                  value={form.containerTitle}
                  onChange={(event) =>
                    update("containerTitle", event.target.value)
                  }
                  placeholder="Tên tạp chí hoặc website"
                />
              </label>
              <label className="form-field">
                <span>Nhà xuất bản</span>
                <input
                  value={form.publisher}
                  onChange={(event) => update("publisher", event.target.value)}
                  placeholder="Nhà xuất bản"
                />
              </label>
              <label className="form-field">
                <span>Nơi xuất bản</span>
                <input
                  value={form.publisherPlace}
                  onChange={(event) =>
                    update("publisherPlace", event.target.value)
                  }
                  placeholder="Hà Nội, Việt Nam"
                />
              </label>
              <label className="form-field">
                <span>Tập (Volume)</span>
                <input
                  value={form.volume}
                  onChange={(event) => update("volume", event.target.value)}
                  placeholder="12"
                />
              </label>
              <label className="form-field">
                <span>Số (Issue)</span>
                <input
                  value={form.issue}
                  onChange={(event) => update("issue", event.target.value)}
                  placeholder="3"
                />
              </label>
              <label className="form-field">
                <span>Trang</span>
                <input
                  value={form.pages}
                  onChange={(event) => update("pages", event.target.value)}
                  placeholder="45–62"
                />
              </label>
              <label className="form-field">
                <span>Lần xuất bản</span>
                <input
                  value={form.edition}
                  onChange={(event) => update("edition", event.target.value)}
                  placeholder="Ấn bản thứ 2"
                />
              </label>
              <label className="form-field span-2">
                <span>DOI</span>
                <input
                  value={form.DOI}
                  onChange={(event) => update("DOI", event.target.value)}
                  placeholder="10.xxxx/xxxxx"
                />
              </label>
              <label className="form-field span-2">
                <span>URL</span>
                <input
                  value={form.URL}
                  onChange={(event) => update("URL", event.target.value)}
                  placeholder="https://..."
                />
              </label>
              <label className="form-field">
                <span>Ngày truy cập</span>
                <input
                  type="date"
                  value={form.accessed}
                  onChange={(event) => update("accessed", event.target.value)}
                />
              </label>
              <label className="form-field span-2">
                <span>Ghi chú / Tóm tắt</span>
                <textarea
                  rows={2}
                  value={form.abstract}
                  onChange={(event) => update("abstract", event.target.value)}
                  placeholder="Thông tin thêm (không bắt buộc)"
                />
              </label>
            </div>
            <div className="dialog-actions">
              <span className="dialog-footnote"></span>
              <button className="primary-button" disabled={saving}>
                {saving ? (
                  <LoaderCircle size={16} className="spin" />
                ) : (
                  <Check size={16} />
                )}
                {isEditing ? "Lưu thay đổi" : "Thêm vào dự án"}
              </button>
            </div>
          </form>
        )}
        {(notice || error) && (
          <div className={error ? "dialog-alert error" : "dialog-alert"}>
            <AlertCircle size={15} />
            {error || notice}
          </div>
        )}
      </section>
    </div>
  );
}
