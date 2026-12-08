import type { Metadata, Viewport } from "next";
import { preconnect } from "react-dom";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Name That Band", template: "%s · Name That Band" },
  description:
    "Hear a 1–3 second snippet of a metalcore, pop-punk, emo or nu-metal song and name the band and the song.",
  applicationName: "Name That Band",
  appleWebApp: { capable: true, title: "Name That Band", statusBarStyle: "black-translucent" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: dark)", color: "#0a0a0c" },
    { media: "(prefers-color-scheme: light)", color: "#f5f5f7" },
  ],
  colorScheme: "dark light",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  // Album covers come from Deezer's CDN; open the connection before the first reveal.
  preconnect("https://cdn-images.dzcdn.net");
  return (
    <html lang="en" className="h-full antialiased">
      <body className="h-full">{children}</body>
    </html>
  );
}
