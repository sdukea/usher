import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "usher",
  description: "Build a flow of yes/no questions and let a model answer them.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en">
      <body className="font-sans antialiased">{children}</body>
    </html>
  );
}
