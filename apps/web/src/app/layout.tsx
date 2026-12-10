import type { Metadata } from "next";
import "./globals.css";
import NetworkBanner from "@/components/NetworkBanner";
import AuthGuard from "@/components/AuthGuard";

export const metadata: Metadata = {
  title: "Spiritual Homeopathy - Clinic Administration",
  description: "Hospital & Clinic ERP Management Portal",
  icons: {
    icon: "/favicon.png",
    shortcut: "/favicon.png",
    apple: "/favicon.png",
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className="h-full antialiased font-sans">
      <body className="min-h-full flex flex-col bg-[#f8fafc] text-slate-800">
        <NetworkBanner />
        <AuthGuard>{children}</AuthGuard>
      </body>
    </html>
  );
}
