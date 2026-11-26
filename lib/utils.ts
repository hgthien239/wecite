import type { Person, RecentProject, Reference } from "@/types";

export function authorLabel(authors: Person[] = []): string {
  if (!authors.length) return "Chưa có thông tin tác giả";
  if (authors.length === 1) return authors[0].literal || [authors[0].given, authors[0].family].filter(Boolean).join(" ");
  if (authors.length === 2) return authors.map((person) => person.literal || [person.given, person.family].filter(Boolean).join(" ")).join(" & ");
  const first = authors[0];
  return `${first.literal || [first.given, first.family].filter(Boolean).join(" ")} và ${authors.length - 1} tác giả khác`;
}

export function displayDate(reference: Reference): string {
  return reference.year || "Chưa rõ năm";
}

export function saveRecentProject(project: RecentProject): void {
  try {
    const current = JSON.parse(localStorage.getItem("wecite:recent") || "[]") as RecentProject[];
    const next = [project, ...current.filter((item) => item.id !== project.id)].slice(0, 8);
    localStorage.setItem("wecite:recent", JSON.stringify(next));
  } catch { /* local history is optional */ }
}

export function readRecentProjects(): RecentProject[] {
  try {
    const value = JSON.parse(localStorage.getItem("wecite:recent") || "[]");
    return Array.isArray(value) ? value.filter((item) => typeof item.id === "string" && typeof item.name === "string") : [];
  } catch { return []; }
}

export function downloadFile(filename: string, content: string, mime = "text/plain;charset=utf-8"): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}
