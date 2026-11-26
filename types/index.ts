export type ReferenceType = "journal-article" | "book" | "book-chapter" | "website" | "report" | "thesis" | "conference-paper" | "newspaper-article" | "webpage" | "dataset" | "software" | "document";
export type Person = { given?: string; family?: string; literal?: string };
export type Reference = {
  id: string; type: ReferenceType; title: string; authors: Person[];
  year?: string; month?: string; day?: string; containerTitle?: string;
  publisher?: string; publisherPlace?: string; volume?: string; issue?: string;
  pages?: string; edition?: string; DOI?: string; URL?: string; accessed?: string;
  language?: string; abstract?: string; source?: string; createdAt?: unknown; updatedAt?: unknown;
};
export type Project = {
  id: string; name: string; style: string;
  sortMode: "author" | "year-desc" | "year-asc" | "added" | "manual";
  createdAt?: unknown; updatedAt?: unknown;
};
export type RecentProject = { id: string; name: string; updatedAt: number };
export type MetadataResult = { reference: Omit<Reference, "id" | "createdAt" | "updatedAt">; source: string; warnings?: string[] };
export type SearchResult = MetadataResult & { score?: number };
