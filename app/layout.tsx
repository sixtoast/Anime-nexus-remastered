import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Anime Nexus Remastered",
  description: "A better way to discover, track and understand the anime you love.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" data-theme="dark">
      <body>{children}</body>
    </html>
  );
}
