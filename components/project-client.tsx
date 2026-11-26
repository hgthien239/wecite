"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ChangeEvent,
  type ReactNode,
} from "react";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  ArrowUpRight,
  BookOpen,
  Check,
  ChevronDown,
  Clipboard,
  Cloud,
  Download,
  FileJson,
  FileText,
  FileType,
  Link2,
  LoaderCircle,
  MoreHorizontal,
  Plus,
  Search,
  Settings2,
  Share2,
  ShieldAlert,
  Sparkles,
  Trash2,
  Upload,
  Users2,
  PencilLine,
  Copy,
  ExternalLink,
  CircleHelp,
} from "lucide-react";
import {
  deleteDoc,
  doc,
  onSnapshot,
  serverTimestamp,
  setDoc,
  updateDoc,
  collection,
  writeBatch,
} from "firebase/firestore";
import { Document, HeadingLevel, Packer, Paragraph, TextRun } from "docx";
import { db } from "@/lib/firebase";
import { CITATION_STYLES } from "@/lib/citation-styles";
import {
  formatBibliography,
  formatInText,
  fromCsl,
  toBibtex,
  toRis,
  type FormattedEntry,
  type FormattedRun,
} from "@/lib/citations";
import {
  authorLabel,
  displayDate,
  downloadFile,
  saveRecentProject,
} from "@/lib/utils";
import type { Project, Reference, RecentProject } from "@/types";
import { ReferenceDialog } from "@/components/reference-dialog";

function timestamp(value: unknown): number {
  if (
    value &&
    typeof value === "object" &&
    "toMillis" in value &&
    typeof (value as { toMillis: unknown }).toMillis === "function"
  )
    return (value as { toMillis: () => number }).toMillis();
  return typeof value === "number" ? value : 0;
}

function sortItems(items: Reference[], mode: Project["sortMode"]): Reference[] {
  const copy = [...items];
  if (mode === "author")
    return copy.sort(
      (a, b) =>
        (a.authors?.[0]?.family || a.title).localeCompare(
          b.authors?.[0]?.family || b.title,
          "vi",
          { sensitivity: "base" },
        ) || (a.year || "").localeCompare(b.year || ""),
    );
  if (mode === "year-desc")
    return copy.sort(
      (a, b) =>
        (b.year || "").localeCompare(a.year || "") ||
        (a.title || "").localeCompare(b.title || "", "vi"),
    );
  if (mode === "year-asc")
    return copy.sort(
      (a, b) =>
        (a.year || "9999").localeCompare(b.year || "9999") ||
        (a.title || "").localeCompare(b.title || "", "vi"),
    );
  return copy.sort((a, b) => timestamp(a.createdAt) - timestamp(b.createdAt));
}

export function ProjectClient({ projectId }: { projectId: string }) {
  const router = useRouter();
  const [project, setProject] = useState<Project | null | undefined>(undefined);
  const [references, setReferences] = useState<Reference[]>([]);
  const [loadingReferences, setLoadingReferences] = useState(true);
  const [fatalError, setFatalError] = useState("");
  const [query, setQuery] = useState("");
  const [style, setStyle] = useState("apa");
  const [sortMode, setSortMode] = useState<Project["sortMode"]>("author");
  const [nameDraft, setNameDraft] = useState("");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<Reference | null>(null);
  const [exportOpen, setExportOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [toast, setToast] = useState("");
  const [copied, setCopied] = useState(false);
  const [importing, setImporting] = useState(false);
  const [formats, setFormats] = useState<FormattedEntry[]>([]);
  const [formatsLoading, setFormatsLoading] = useState(false);

  useEffect(() => {
    const projectRef = doc(db, "projects", projectId);
    const unsubscribeProject = onSnapshot(
      projectRef,
      (snapshot) => {
        if (!snapshot.exists()) {
          setProject(null);
          return;
        }
        const data = snapshot.data();
        const nextProject = {
          id: projectId,
          name: String(data.name || "Dự án chưa đặt tên"),
          style: String(data.style || "apa"),
          sortMode: (data.sortMode || "author") as Project["sortMode"],
          createdAt: data.createdAt,
          updatedAt: data.updatedAt,
        };
        setProject(nextProject);
        setNameDraft(nextProject.name);
        setStyle(nextProject.style);
        setSortMode(nextProject.sortMode);
        saveRecentProject({
          id: projectId,
          name: nextProject.name,
          updatedAt: Date.now(),
        } satisfies RecentProject);
        setFatalError("");
      },
      (error) => {
        setFatalError(
          error.message.includes("permission") ||
            error.code === "permission-denied"
            ? "Firestore đang từ chối quyền truy cập. Hãy cập nhật Rules bằng file firestore.rules đi kèm project."
            : error.message,
        );
        setProject(null);
      },
    );
    const referencesRef = collection(db, "projects", projectId, "references");
    const unsubscribeReferences = onSnapshot(
      referencesRef,
      (snapshot) => {
        setReferences(
          snapshot.docs.map((item) => ({
            id: item.id,
            ...(item.data() as Omit<Reference, "id">),
          })),
        );
        setLoadingReferences(false);
      },
      (error) => {
        setFatalError(
          error.message.includes("permission") ||
            error.code === "permission-denied"
            ? "Bạn chưa có quyền đọc danh mục. Kiểm tra Firestore Rules trong file đi kèm."
            : error.message,
        );
        setLoadingReferences(false);
      },
    );
    return () => {
      unsubscribeProject();
      unsubscribeReferences();
    };
  }, [projectId]);

  const sortedReferences = useMemo(
    () => sortItems(references, sortMode),
    [references, sortMode],
  );
  const visibleReferences = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    if (!normalized) return sortedReferences;
    return sortedReferences.filter((reference) =>
      [
        reference.title,
        reference.containerTitle,
        reference.DOI,
        reference.URL,
        authorLabel(reference.authors),
        reference.year,
      ]
        .join(" ")
        .toLowerCase()
        .includes(normalized),
    );
  }, [sortedReferences, query]);

  useEffect(() => {
    let active = true;
    setFormats([]);
    if (!sortedReferences.length) return;
    setFormatsLoading(true);
    formatBibliography(sortedReferences, style)
      .then((entries) => {
        if (active) setFormats(entries);
      })
      .catch(() => {
        if (active)
          setFormats(
            sortedReferences.map((reference) => ({
              text: reference.title,
              runs: [{ text: reference.title }],
            })),
          );
      })
      .finally(() => {
        if (active) setFormatsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [sortedReferences, style]);

  const notify = useCallback((message: string) => {
    setToast(message);
    window.setTimeout(() => setToast(""), 2400);
  }, []);

  async function saveProjectField(
    field: "name" | "style" | "sortMode",
    value: string,
  ) {
    try {
      await updateDoc(doc(db, "projects", projectId), {
        [field]: value,
        updatedAt: serverTimestamp(),
      });
    } catch {
      notify("Không thể cập nhật dự án. Kiểm tra kết nối Firestore.");
    }
  }

  async function saveReference(
    value: Omit<Reference, "id" | "createdAt" | "updatedAt">,
  ) {
    const duplicate = value.DOI
      ? references.find(
          (reference) =>
            reference.DOI?.toLowerCase() === value.DOI?.toLowerCase() &&
            reference.id !== editing?.id,
        )
      : undefined;
    if (duplicate)
      throw new Error("Tài liệu có DOI này đã tồn tại trong dự án.");
    if (editing) {
      await updateDoc(
        doc(db, "projects", projectId, "references", editing.id),
        { ...value, updatedAt: serverTimestamp() },
      );
      notify("Đã cập nhật tài liệu cho cả nhóm.");
      return;
    }
    const referenceRef = doc(
      collection(db, "projects", projectId, "references"),
    );
    await setDoc(referenceRef, {
      ...value,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    notify("Đã thêm tài liệu vào thư mục.");
  }

  function addNew() {
    setEditing(null);
    setDialogOpen(true);
  }
  function editReference(reference: Reference) {
    setEditing(reference);
    setDialogOpen(true);
  }

  async function removeReference(reference: Reference) {
    if (
      !window.confirm(
        `Xóa “${reference.title}” khỏi dự án? Thao tác này sẽ đồng bộ với các thành viên khác.`,
      )
    )
      return;
    try {
      await deleteDoc(
        doc(db, "projects", projectId, "references", reference.id),
      );
      notify("Đã xóa tài liệu.");
    } catch {
      notify("Không thể xóa tài liệu. Vui lòng thử lại.");
    }
  }

  async function copyShareLink() {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      notify("Đã sao chép link chia sẻ.");
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      notify("Trình duyệt không cho phép sao chép link.");
    }
  }

  async function copyBibliography() {
    const isNumbered = [
      "ieee",
      "vancouver",
      "nature",
      "american-medical-association",
    ].includes(style);
    const text = formats
      .map((entry, index) =>
        isNumbered ? `${index + 1}. ${entry.text}` : entry.text,
      )
      .join("\n\n");
    try {
      await navigator.clipboard.writeText(text);
      notify("Đã sao chép danh mục tham khảo.");
    } catch {
      notify("Không thể sao chép nội dung.");
    }
  }

  async function exportWord() {
    if (!formats.length) return;
    const selectedStyle =
      CITATION_STYLES.find((item) => item.id === style)?.name || style;
    const numericStyle = [
      "ieee",
      "vancouver",
      "nature",
      "american-medical-association",
    ].includes(style);
    const children = [
      new Paragraph({
        text: "TÀI LIỆU THAM KHẢO",
        heading: HeadingLevel.HEADING_1,
        spacing: { after: 160 },
      }),
      new Paragraph({
        children: [
          new TextRun({
            text: `${project?.name || "WeCite"} · ${selectedStyle}`,
            italics: true,
            color: "687084",
            size: 20,
          }),
        ],
        spacing: { after: 360 },
      }),
      ...formats.map(
        (entry, index) =>
          new Paragraph({
            children: [
              ...(numericStyle
                ? [
                    new TextRun({
                      text: `${index + 1}. `,
                      font: "Times New Roman",
                      size: 24,
                    }),
                  ]
                : []),
              ...entry.runs.map(
                (run) =>
                  new TextRun({
                    text: run.text,
                    italics: run.italics,
                    bold: run.bold,
                    underline: run.underline ? {} : undefined,
                    superScript: run.superScript,
                    subScript: run.subScript,
                    smallCaps: run.smallCaps,
                    font: "Times New Roman",
                    size: 24,
                  }),
              ),
            ],
            indent: { left: 720, hanging: 360 },
            spacing: { after: 180, line: 360 },
          }),
      ),
    ];
    const document = new Document({
      creator: "WeCite",
      title: `${project?.name || "WeCite"} - Tài liệu tham khảo`,
      sections: [
        {
          properties: {
            page: {
              margin: { top: 1440, right: 1440, bottom: 1440, left: 1440 },
            },
          },
          children,
        },
      ],
    });
    const blob = await Packer.toBlob(document);
    const url = URL.createObjectURL(blob);
    const anchor = window.document.createElement("a");
    anchor.href = url;
    anchor.download = `${safeFilename(project?.name || "wecite")}-references.docx`;
    window.document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
    setExportOpen(false);
    notify("Đã tạo file Word.");
  }

  async function importFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setImporting(true);
    try {
      if (file.size > 10 * 1024 * 1024)
        throw new Error("Tệp nhập tối đa 10 MB.");
      const text = await file.text();
      const ext = file.name.toLowerCase().split(".").pop();
      let imported: Array<Omit<Reference, "id" | "createdAt" | "updatedAt">> =
        [];
      if (ext === "json") {
        const parsed = JSON.parse(text) as unknown;
        const records: unknown[] = Array.isArray(parsed)
          ? parsed
          : parsed &&
              typeof parsed === "object" &&
              Array.isArray((parsed as { references?: unknown[] }).references)
            ? (parsed as { references: unknown[] }).references
            : [];
        imported = records.map((item) => {
          if (!item || typeof item !== "object" || Array.isArray(item))
            throw new Error("Tệp JSON có bản ghi không hợp lệ.");
          const value = item as Record<string, unknown>;
          let reference: Record<string, unknown>;
          if (
            typeof value.title === "string" &&
            typeof value.type === "string" &&
            Array.isArray(value.authors)
          ) {
            reference = Object.fromEntries(
              Object.entries(value).filter(
                ([key]) => !["id", "createdAt", "updatedAt"].includes(key),
              ),
            );
          } else {
            reference = fromCsl(value) as unknown as Record<string, unknown>;
          }
          const cleaned = Object.fromEntries(
            Object.entries(reference).filter(
              ([, field]) => field !== undefined,
            ),
          );
          if (typeof cleaned.title !== "string" || !cleaned.title.trim())
            throw new Error("Tệp có tài liệu thiếu tiêu đề.");
          if (!Array.isArray(cleaned.authors)) cleaned.authors = [];
          return cleaned as unknown as Omit<
            Reference,
            "id" | "createdAt" | "updatedAt"
          >;
        });
      } else if (ext === "bib" || ext === "bibtex" || ext === "ris") {
        const [{ Cite }] = await Promise.all([
          import("@citation-js/core"),
          import("@citation-js/plugin-bibtex"),
          import("@citation-js/plugin-ris"),
        ]);
        const cite = await Cite.async(text);
        imported = (cite.data as Record<string, unknown>[]).map((item) =>
          fromCsl(item),
        );
      } else {
        throw new Error(
          "Định dạng chưa hỗ trợ. Hãy dùng .bib, .ris hoặc .json.",
        );
      }
      if (!imported.length)
        throw new Error("Không tìm thấy bản ghi hợp lệ trong tệp.");
      const referenceCollection = collection(
        db,
        "projects",
        projectId,
        "references",
      );
      const existingDOIs = new Set(
        references.map((item) => item.DOI?.toLowerCase()).filter(Boolean),
      );
      const seenDOIs = new Set<string>();
      const unique = imported.filter((item) => {
        const doi = item.DOI?.trim().toLowerCase();
        if (!doi) return true;
        if (existingDOIs.has(doi) || seenDOIs.has(doi)) return false;
        seenDOIs.add(doi);
        return true;
      });
      for (let offset = 0; offset < unique.length; offset += 450) {
        const batch = writeBatch(db);
        unique.slice(offset, offset + 450).forEach((item) => {
          const referenceRef = doc(referenceCollection);
          batch.set(referenceRef, {
            ...item,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        });
        await batch.commit();
      }
      notify(
        `Đã nhập ${unique.length} tài liệu${imported.length !== unique.length ? ` · bỏ qua ${imported.length - unique.length} bản trùng DOI` : ""}.`,
      );
    } catch (cause) {
      notify(cause instanceof Error ? cause.message : "Không thể nhập tệp.");
    } finally {
      setImporting(false);
    }
  }

  function exportBibtex() {
    downloadFile(
      `${safeFilename(project?.name || "wecite")}.bib`,
      sortedReferences.map(toBibtex).join("\n\n"),
    );
    setExportOpen(false);
  }
  function exportRis() {
    downloadFile(
      `${safeFilename(project?.name || "wecite")}.ris`,
      sortedReferences.map(toRis).join("\n"),
    );
    setExportOpen(false);
  }
  function exportJson() {
    downloadFile(
      `${safeFilename(project?.name || "wecite")}.json`,
      JSON.stringify(sortedReferences, null, 2),
      "application/json;charset=utf-8",
    );
    setExportOpen(false);
  }

  if (project === undefined)
    return (
      <div className="loading-screen">
        <span className="brand-mark">
          <BookOpen size={19} />
        </span>
        <LoaderCircle className="spin" size={22} />
        <p>Đang kết nối không gian làm việc…</p>
      </div>
    );
  if (!project)
    return (
      <main className="not-found-screen">
        <a className="brand" href="/">
          <span className="brand-mark">
            <BookOpen size={18} />
          </span>
          <span>wecite</span>
        </a>
        <div className="not-found-card">
          <div className="not-found-icon">
            <ShieldAlert size={25} />
          </div>
          <h1>Không mở được dự án</h1>
          <p>
            {fatalError ||
              "Link có thể đã sai, dự án không tồn tại hoặc quyền Firestore chưa được cấu hình."}
          </p>
          <a href="/" className="primary-button">
            <ArrowLeft size={16} /> Về trang chủ
          </a>
          <p className="not-found-hint">
            Nếu bạn vừa tạo project, hãy kiểm tra file{" "}
            <code>firestore.rules</code> và Publish Rules trong Firebase
            Console.
          </p>
        </div>
      </main>
    );

  return (
    <main className="workspace-shell">
      <header className="workspace-nav">
        <a className="brand" href="/">
          <span className="brand-mark">
            <BookOpen size={18} />
          </span>
          <span>wecite</span>
        </a>
        <div className="workspace-nav-actions">
          <button
            className="outline-button share-button"
            onClick={() => void copyShareLink()}
          >
            {copied ? <Check size={15} /> : <Share2 size={15} />}
            {copied ? "Đã sao chép" : "Chia sẻ dự án"}
          </button>
          <button
            className="mobile-share icon-button"
            onClick={() => void copyShareLink()}
            aria-label="Chia sẻ"
          >
            <Share2 size={17} />
          </button>
        </div>
      </header>

      <div className="workspace-main">
        <section className="workspace-heading">
          <div className="heading-copy">
            <div className="eyebrow">
              <Users2 size={13} /> DỰ ÁN
            </div>
            <input
              className="project-title-input"
              value={nameDraft}
              onChange={(event) => setNameDraft(event.target.value)}
              onBlur={() => {
                if (nameDraft.trim() && nameDraft.trim() !== project.name)
                  void saveProjectField("name", nameDraft.trim());
                else setNameDraft(project.name);
              }}
              onKeyDown={(event) => {
                if (event.key === "Enter") event.currentTarget.blur();
              }}
              aria-label="Tên dự án"
            />
          </div>
        </section>

        {fatalError && (
          <div className="workspace-alert">
            <ShieldAlert size={16} />
            {fatalError}
          </div>
        )}

        <section className="workspace-grid">
          <div className="library-panel panel-surface">
            <div className="panel-heading library-heading">
              <div>
                <h2>
                  Thư viện tài liệu{" "}
                  <span className="count-badge">{references.length}</span>
                </h2>
              </div>
              <button
                className="primary-button add-source-button"
                onClick={addNew}
              >
                <Plus size={16} /> Thêm tài liệu
              </button>
            </div>
            <div className="library-toolbar">
              <div className="search-box">
                <Search size={16} />
                <input
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="Tìm theo tên, tác giả, DOI…"
                />
                <kbd>⌘ K</kbd>
              </div>
              <button
                className="toolbar-icon-button"
                title="Tùy chọn thư viện"
                onClick={() => setMoreOpen((value) => !value)}
              >
                <Settings2 size={17} />
              </button>
              {moreOpen && (
                <div className="toolbar-popover">
                  <label className="popover-label">Sắp xếp thư viện</label>
                  <select
                    value={sortMode}
                    onChange={(event) => {
                      const value = event.target.value as Project["sortMode"];
                      setSortMode(value);
                      void saveProjectField("sortMode", value);
                    }}
                  >
                    <option value="author">Tác giả A → Z</option>
                    <option value="year-desc">Năm mới nhất</option>
                    <option value="year-asc">Năm cũ nhất</option>
                    <option value="added">Thời gian thêm</option>
                    <option value="manual">Thứ tự thêm</option>
                  </select>
                  <label className="popover-label import-label">
                    Nhập dữ liệu
                  </label>
                  <label className="popover-upload">
                    <Upload size={15} /> Chọn .bib / .ris / .json
                    <input
                      type="file"
                      accept=".bib,.bibtex,.ris,.json"
                      onChange={(event) => void importFile(event)}
                    />
                  </label>
                </div>
              )}
            </div>
            <div className="reference-list">
              {loadingReferences ? (
                <div className="list-empty">
                  <LoaderCircle className="spin" size={21} />
                  <span>Đang tải danh mục…</span>
                </div>
              ) : visibleReferences.length === 0 ? (
                <div className="empty-library">
                  <div className="empty-illustration">
                    <BookOpen size={27} />
                    <Sparkles size={14} />
                  </div>
                  <h3>
                    {query
                      ? "Không tìm thấy tài liệu"
                      : "Thư viện đang chờ nguồn đầu tiên"}
                  </h3>
                  <p>
                    {query
                      ? "Thử từ khóa khác hoặc xóa bộ lọc."
                      : "Thêm bằng DOI, ISBN, link bài báo hoặc nhập thủ công để bắt đầu tạo danh mục."}
                  </p>
                  {!query && (
                    <button className="secondary-button" onClick={addNew}>
                      <Plus size={15} /> Thêm nguồn đầu tiên
                    </button>
                  )}
                </div>
              ) : (
                visibleReferences.map((reference) => (
                  <ReferenceRow
                    key={reference.id}
                    reference={reference}
                    index={sortedReferences.findIndex(
                      (item) => item.id === reference.id,
                    )}
                    style={style}
                    onEdit={() => editReference(reference)}
                    onDelete={() => void removeReference(reference)}
                    onToast={notify}
                  />
                ))
              )}
            </div>
          </div>

          <aside className="preview-panel panel-surface">
            <div className="panel-heading preview-heading">
              <div>
                <h2>Danh mục tham khảo</h2>
              </div>
              <div className="preview-actions">
                <button
                  className="preview-icon-button"
                  title="Sao chép danh mục"
                  onClick={() => void copyBibliography()}
                  disabled={!formats.length}
                >
                  <Clipboard size={16} />
                </button>
                <div className="export-menu-wrap">
                  <button
                    className="export-button"
                    onClick={() => setExportOpen((value) => !value)}
                    disabled={!references.length}
                  >
                    <Download size={15} /> Xuất file <ChevronDown size={14} />
                  </button>
                  {exportOpen && (
                    <div className="export-popover">
                      <button onClick={() => void exportWord()}>
                        <FileText size={16} />
                        <span>
                          <strong>Microsoft Word</strong>
                          <small>.docx</small>
                        </span>
                      </button>
                      <button onClick={exportBibtex}>
                        <FileType size={16} />
                        <span>
                          <strong>BibTeX</strong>
                          <small>.bib · LaTeX / Overleaf</small>
                        </span>
                      </button>
                      <button onClick={exportRis}>
                        <FileText size={16} />
                        <span>
                          <strong>RIS</strong>
                          <small>.ris · Zotero, Mendeley</small>
                        </span>
                      </button>
                      <button onClick={exportJson}>
                        <FileJson size={16} />
                        <span>
                          <strong>JSON</strong>
                          <small>Sao lưu dữ liệu</small>
                        </span>
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </div>
            <div className="citation-settings">
              <label>
                <span>Kiểu trích dẫn</span>
                <div className="select-wrap">
                  <select
                    value={style}
                    onChange={(event) => {
                      setStyle(event.target.value);
                      void saveProjectField("style", event.target.value);
                    }}
                  >
                    {CITATION_STYLES.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.name}
                      </option>
                    ))}
                  </select>
                  <ChevronDown size={15} />
                </div>
              </label>
              <label>
                <span>Sắp xếp</span>
                <div className="select-wrap">
                  <select
                    value={sortMode}
                    onChange={(event) => {
                      const value = event.target.value as Project["sortMode"];
                      setSortMode(value);
                      void saveProjectField("sortMode", value);
                    }}
                  >
                    <option value="author">Theo tác giả (A–Z)</option>
                    <option value="year-desc">Năm xuất bản (mới → cũ)</option>
                    <option value="year-asc">Năm xuất bản (cũ → mới)</option>
                    <option value="added">Thứ tự thêm vào</option>
                    <option value="manual">Thứ tự ban đầu</option>
                  </select>
                  <ChevronDown size={15} />
                </div>
              </label>
            </div>
            <div className="bibliography-content">
              {references.length === 0 ? (
                <div className="preview-empty">
                  <div className="preview-empty-art">
                    <FileText size={27} />
                  </div>
                  <strong>Danh mục sẽ hiển thị tại đây</strong>
                  <p>
                    Thêm tài liệu vào thư viện để xem trước trích dẫn theo chuẩn
                    đã chọn.
                  </p>
                </div>
              ) : formatsLoading ? (
                <div className="preview-loading">
                  <LoaderCircle className="spin" size={18} /> Đang định dạng tài
                  liệu…
                </div>
              ) : (
                formats.map((entry, index) => (
                  <div
                    className="bibliography-entry"
                    key={`${sortedReferences[index]?.id || index}-${style}`}
                  >
                    <span className="entry-marker">
                      {[
                        "ieee",
                        "vancouver",
                        "nature",
                        "american-medical-association",
                      ].includes(style)
                        ? `${index + 1}.`
                        : ""}
                    </span>
                    <p>
                      {entry.runs.map((run, runIndex) =>
                        renderFormattedRun(run, runIndex),
                      )}
                    </p>
                    <button
                      title="Sao chép trích dẫn trong bài"
                      onClick={() => {
                        const value = sortedReferences[index];
                        void navigator.clipboard
                          .writeText(formatInText(value, style, index))
                          .then(() =>
                            notify("Đã sao chép trích dẫn trong bài."),
                          );
                      }}
                    >
                      <Copy size={13} />
                    </button>
                  </div>
                ))
              )}
            </div>
          </aside>
        </section>
      </div>

      <ReferenceDialog
        open={dialogOpen}
        onClose={() => setDialogOpen(false)}
        onSave={saveReference}
        initialReference={editing}
      />
      {toast && (
        <div className="toast-message">
          <Check size={15} /> {toast}
        </div>
      )}
      {importing && (
        <div className="importing-overlay">
          <LoaderCircle className="spin" size={20} /> Đang nhập dữ liệu và đồng
          bộ…
        </div>
      )}
    </main>
  );
}

function ReferenceRow({
  reference,
  index,
  style,
  onEdit,
  onDelete,
  onToast,
}: {
  reference: Reference;
  index: number;
  style: string;
  onEdit: () => void;
  onDelete: () => void;
  onToast: (message: string) => void;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const safeUrl = reference.URL ? safeExternalUrl(reference.URL) : "";
  const typeNames: Record<string, string> = {
    "journal-article": "BÀI BÁO KHOA HỌC",
    book: "SÁCH",
    "book-chapter": "CHƯƠNG SÁCH",
    website: "WEBSITE",
    webpage: "TRANG WEB",
    "conference-paper": "HỘI THẢO",
    report: "BÁO CÁO",
    thesis: "LUẬN VĂN",
    "newspaper-article": "BÁO / TẠP CHÍ",
    dataset: "DỮ LIỆU",
    software: "PHẦN MỀM",
    document: "TÀI LIỆU",
  };
  return (
    <article className="reference-row">
      <div className="reference-index">
        {String(index + 1).padStart(2, "0")}
      </div>
      <div className="reference-main">
        <div className="reference-label-line">
          <span className="reference-type-tag">
            {typeNames[reference.type] || "TÀI LIỆU"}
          </span>
          {reference.DOI && (
            <span className="doi-indicator">
              <span /> DOI
            </span>
          )}
        </div>
        <h3>{reference.title || "Chưa có tiêu đề"}</h3>
        <p className="reference-authors">
          {authorLabel(reference.authors)} <span>·</span>{" "}
          {displayDate(reference)}
        </p>
        <div className="reference-details">
          {reference.containerTitle && <span>{reference.containerTitle}</span>}
          {reference.volume && <span>Vol. {reference.volume}</span>}
          {reference.pages && <span>pp. {reference.pages}</span>}
        </div>
        {reference.DOI && (
          <a
            className="reference-doi"
            href={`https://doi.org/${reference.DOI.replace(/^https?:\/\/(dx\.)?doi\.org\//i, "")}`}
            target="_blank"
            rel="noreferrer"
          >
            doi.org/
            {reference.DOI.replace(/^https?:\/\/(dx\.)?doi\.org\//i, "")}{" "}
            <ExternalLink size={11} />
          </a>
        )}
        {!reference.DOI && safeUrl && (
          <a
            className="reference-doi"
            href={safeUrl}
            target="_blank"
            rel="noreferrer"
          >
            {safeDomain(safeUrl)} <ExternalLink size={11} />
          </a>
        )}
      </div>
      <div className="reference-actions">
        <button
          title="Sao chép trích dẫn"
          onClick={() =>
            void navigator.clipboard
              .writeText(formatInText(reference, style, index))
              .then(() => onToast("Đã sao chép trích dẫn trong bài."))
          }
        >
          <Clipboard size={15} />
        </button>
        <button title="Chỉnh sửa" onClick={onEdit}>
          <PencilLine size={15} />
        </button>
        <div className="row-menu-wrap">
          <button
            title="Thêm tùy chọn"
            onClick={() => setMenuOpen((value) => !value)}
          >
            <MoreHorizontal size={16} />
          </button>
          {menuOpen && (
            <div className="row-menu">
              <button
                onClick={() => {
                  onEdit();
                  setMenuOpen(false);
                }}
              >
                <PencilLine size={14} /> Chỉnh sửa
              </button>
              <button
                className="danger-item"
                onClick={() => {
                  onDelete();
                  setMenuOpen(false);
                }}
              >
                <Trash2 size={14} /> Xóa tài liệu
              </button>
            </div>
          )}
        </div>
      </div>
    </article>
  );
}

function safeExternalUrl(value: string): string {
  try {
    const parsed = new URL(value);
    return ["http:", "https:"].includes(parsed.protocol)
      ? parsed.toString()
      : "";
  } catch {
    return "";
  }
}
function safeDomain(value: string): string {
  try {
    return new URL(value).hostname;
  } catch {
    return value;
  }
}

function renderFormattedRun(run: FormattedRun, key: number) {
  let content: ReactNode = run.text;
  if (run.italics) content = <em>{content}</em>;
  if (run.bold) content = <strong>{content}</strong>;
  if (run.underline) content = <u>{content}</u>;
  if (run.superScript) content = <sup>{content}</sup>;
  if (run.subScript) content = <sub>{content}</sub>;
  if (run.smallCaps) {
    content = <span style={{ fontVariant: "small-caps" }}>{content}</span>;
  }
  return <span key={key}>{content}</span>;
}

function safeFilename(value: string): string {
  return (
    value
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-zA-Z0-9-_]+/g, "-")
      .replace(/^-|-$/g, "")
      .toLowerCase() || "wecite"
  );
}
