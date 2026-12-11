import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Anime Nexus Remastered — Find the worlds you want to stay in",
  description: "Discover anime through the stories, worlds and feelings that matter to you. A more considered way to explore and keep track.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
