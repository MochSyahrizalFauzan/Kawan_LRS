import type { Metadata } from "next";
import { Plus_Jakarta_Sans } from "next/font/google";
import { COMPANY_NAME } from "@kawan-lrs/shared";
import "./globals.css";

const plusJakartaSans = Plus_Jakarta_Sans({
  variable: "--font-plus-jakarta-sans",
  subsets: ["latin"],
  display: "swap",
});

export const metadata: Metadata = {
  title: `KAWAN LRS — ${COMPANY_NAME}`,
  description:
    "Portal Survei Kepuasan Pelanggan (FRM-QOP-06-02) dan Manajemen Keluhan PT Len Railway Systems.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="id" data-scroll-behavior="smooth" className={`${plusJakartaSans.variable} h-full antialiased`}>
      <body className="min-h-full bg-[var(--c-surface-canvas)] font-sans text-[var(--c-text-primary)]">
        {children}
      </body>
    </html>
  );
}
