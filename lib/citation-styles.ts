export const CITATION_STYLES = [
  { id: "apa", name: "APA 7th edition", group: "Phổ biến", description: "Tâm lý học, kinh doanh, khoa học xã hội" },
  { id: "modern-language-association", name: "MLA 9th edition", group: "Phổ biến", description: "Ngôn ngữ, văn học, nhân văn" },
  { id: "chicago-author-date", name: "Chicago 17th — Author-Date", group: "Phổ biến", description: "Khoa học xã hội và nghiên cứu liên ngành" },
  { id: "chicago-fullnote-bibliography", name: "Chicago 17th — Notes & Bibliography", group: "Phổ biến", description: "Lịch sử và nhân văn" },
  { id: "harvard1", name: "Harvard", group: "Phổ biến", description: "Biến thể Harvard author-date" },
  { id: "ieee", name: "IEEE", group: "Kỹ thuật", description: "Kỹ thuật, điện tử, công nghệ" },
  { id: "vancouver", name: "Vancouver", group: "Y sinh", description: "Y học và khoa học sức khỏe" },
  { id: "american-medical-association", name: "AMA 11th edition", group: "Y sinh", description: "Y khoa và nghiên cứu lâm sàng" },
  { id: "nature", name: "Nature", group: "Khoa học", description: "Khoa học tự nhiên" },
  { id: "american-chemical-society", name: "ACS", group: "Khoa học", description: "Hóa học và khoa học vật liệu" },
  { id: "elsevier-with-titles", name: "Elsevier (with titles)", group: "Khoa học", description: "Tạp chí và xuất bản khoa học" },
  { id: "iso690-author-date-en", name: "ISO 690 — Author-Date", group: "Khác", description: "Chuẩn thư mục quốc tế" }
] as const;
export type CitationStyleId = (typeof CITATION_STYLES)[number]["id"];
export const STYLE_IDS = new Set<string>(CITATION_STYLES.map((style) => style.id));
