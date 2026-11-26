"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowUpRight,
  BookOpen,
  Check,
  ChevronRight,
  FileText,
  FolderPlus,
  Layers3,
  Link2,
  LoaderCircle,
  Plus,
  Search,
  ShieldCheck,
  Sparkles,
  Users2,
  WandSparkles,
} from "lucide-react";
import { doc, serverTimestamp, setDoc } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { createShareId, extractProjectId } from "@/lib/project-id";
import { readRecentProjects, saveRecentProject } from "@/lib/utils";
import type { RecentProject } from "@/types";

export function HomePage() {
  const router = useRouter();
  const [projectName, setProjectName] = useState("");
  const [joinValue, setJoinValue] = useState("");
  const [recent, setRecent] = useState<RecentProject[]>([]);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => setRecent(readRecentProjects()), []);

  async function createProject(event: FormEvent) {
    event.preventDefault();
    if (creating) return;
    const name = projectName.trim() || "Dự án chưa đặt tên";
    setCreating(true);
    setError("");
    try {
      const id = createShareId();
      await setDoc(doc(db, "projects", id), {
        name,
        style: "apa",
        sortMode: "author",
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        app: "wecite",
        schemaVersion: 1,
      });
      saveRecentProject({ id, name, updatedAt: Date.now() });
      router.push(`/p/${id}`);
    } catch (cause) {
      const message =
        cause instanceof Error ? cause.message : "Không thể tạo dự án.";
      setError(
        message.includes("permission") || message.includes("insufficient")
          ? "Firestore đang chặn quyền ghi. Hãy cập nhật Firestore Rules theo file firestore.rules trong project rồi thử lại."
          : message,
      );
      setCreating(false);
    }
  }

  function openProject(event: FormEvent) {
    event.preventDefault();
    const id = extractProjectId(joinValue);
    if (!id) {
      setError(
        "Link WeCite chưa đúng. Hãy dán đường dẫn dạng /p/… hoặc mã dự án 43 ký tự.",
      );
      return;
    }
    router.push(`/p/${id}`);
  }

  return (
    <main className="home-shell">
      <header className="home-nav">
        <a className="brand" href="/" aria-label="WeCite trang chủ">
          <span className="brand-mark">
            <BookOpen size={19} strokeWidth={2.2} />
          </span>
          <span>wecite</span>
        </a>
      </header>

      <section className="hero-section">
        <div className="hero-copy">
          <h1>
            Trích dẫn tài liệu
            <br />
            <span>tại một nơi duy nhất</span>
          </h1>
          <p className="hero-description">
            Tạo thư mục tài liệu, trích dẫn đúng chuẩn và cùng cả nhóm hoàn
            thiện danh mục tham khảo — tất cả được đồng bộ theo thời gian thực.
          </p>
          <div className="hero-points">
            <span>
              <Check size={15} /> Không cần đăng nhập
            </span>
            <span>
              <Check size={15} /> Chia sẻ bằng một đường link
            </span>
            <span>
              <Check size={15} /> Tự động cập nhật trích dẫn
            </span>
          </div>
        </div>

        <div className="create-card">
          <div className="card-orb orb-one" />
          <div className="card-orb orb-two" />
          <div className="create-card-head">
            <div className="create-icon">
              <FolderPlus size={20} />
            </div>
            <div>
              <h2>Bắt đầu một dự án</h2>
            </div>
          </div>
          <form onSubmit={createProject} className="create-form">
            <label htmlFor="project-name">Tên dự án</label>
            <input
              id="project-name"
              value={projectName}
              onChange={(event) => setProjectName(event.target.value)}
              placeholder="Ví dụ: Báo cáo nghiên cứu thị trường"
              maxLength={100}
            />
            <button
              className="primary-button full-button"
              disabled={creating}
              type="submit"
            >
              {creating ? (
                <LoaderCircle className="spin" size={17} />
              ) : (
                <Plus size={17} />
              )}
              {creating ? "Đang tạo dự án…" : "Tạo dự án mới"}
              {!creating && (
                <ArrowUpRight size={16} className="button-end-icon" />
              )}
            </button>
          </form>
          <div className="or-divider">
            <span />
            hoặc
            <span />
          </div>
          <form className="join-form" onSubmit={openProject}>
            <div className="join-input-wrap">
              <Link2 size={16} />
              <input
                aria-label="Link dự án"
                value={joinValue}
                onChange={(event) => setJoinValue(event.target.value)}
                placeholder="Dán link dự án được chia sẻ…"
              />
            </div>
            <button className="secondary-button" type="submit">
              Tham gia <ChevronRight size={16} />
            </button>
          </form>
          {error && <div className="inline-error">{error}</div>}
        </div>
      </section>

      {recent.length > 0 && (
        <section className="recent-section">
          <div className="section-heading">
            <div>
              <h2>Dự án gần đây</h2>
            </div>
          </div>
          <div className="recent-grid">
            {recent.map((item) => (
              <button
                key={item.id}
                className="recent-card"
                onClick={() => router.push(`/p/${item.id}`)}
              >
                <span className="recent-file">
                  <FileText size={18} />
                </span>
                <span className="recent-name">{item.name}</span>
                <span className="recent-open">
                  <ArrowUpRight size={16} />
                </span>
              </button>
            ))}
          </div>
        </section>
      )}
    </main>
  );
}
