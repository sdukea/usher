import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "usher: sort messages with yes/no questions",
  description: "Draw your rules as yes/no questions. AI answers each one, and you see why every message went where it did.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en">
      <body className="font-sans antialiased">{children}</body>
    </html>
  );
}
