import type { Metadata, Viewport } from "next";
import { NoticeProvider } from "@/components/notice";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Kiran DMS", template: "%s · Kiran DMS" },
  description: "Kiran Company distribution management",
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#7a2e4a",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <NoticeProvider>{children}</NoticeProvider>
      </body>
    </html>
  );
}
