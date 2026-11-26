import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: "WeCite - Trích dẫn cùng nhau",
  description:
    "Quản lý tài liệu tham khảo và tạo danh mục trích dẫn cộng tác theo thời gian thực.",
  applicationName: "WeCite",
  keywords: [
    "citation manager",
    "trích dẫn",
    "bibliography",
    "CSL",
    "Crossref",
    "reference manager",
  ],
  icons: { icon: "/favicon.svg" },
};

export default function RootLayout({
  children,
}: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="vi">
      <body>{children}</body>
    </html>
  );
}
