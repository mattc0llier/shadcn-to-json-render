import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "shadcn to json-render Converter",
  description: "Convert shadcn registry components to json-render catalogues",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
