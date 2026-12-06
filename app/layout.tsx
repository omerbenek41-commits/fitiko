import "./globals.css";
import type { Metadata, Viewport } from "next";
import SW from "./sw";

export const metadata: Metadata = {
  title: "PT-Flow",
  description: "Antrenör & öğrenci yönetim sistemi: program, beslenme, randevu ve gelişim takibi",
  manifest: "./manifest.webmanifest",
  icons: { icon: [{ url: "./icon.svg", type: "image/svg+xml" }, { url: "./icon-192.png", sizes: "192x192", type: "image/png" }], apple: "./apple-touch-icon.png" },
  appleWebApp: { capable: true, title: "PT-Flow", statusBarStyle: "black-translucent" },
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#0d0f0e" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="tr">
      <body className="mx-auto max-w-2xl">
        <div className="statusbar-shield" aria-hidden />
        {children}
        <SW />
      </body>
    </html>
  );
}
