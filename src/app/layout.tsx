import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { BRAND_PIGMENTS } from "@/lib/visualizer/types";
import "./globals.css";
import "./studio.css";
import "./sequence.css";
import "./library.css";

const display = localFont({
  src: "./fonts/Unbounded-Variable.woff2",
  variable: "--font-unbounded",
  declarations: [{ prop: "font-family", value: "Unbounded" }],
  weight: "400 600",
  style: "normal",
  display: "swap",
});

const mono = localFont({
  src: [
    { path: "./fonts/DMMono-Regular.woff2", weight: "400", style: "normal" },
    { path: "./fonts/DMMono-Medium.woff2", weight: "500", style: "normal" },
  ],
  variable: "--font-dm-mono",
  declarations: [{ prop: "font-family", value: "DM Mono" }],
  display: "swap",
});

export const metadata: Metadata = {
  title: "AV/01 — Audio Visualizer",
  metadataBase: new URL("https://my-audio-visualizer-tz37.vercel.app"),
  other: process.env.VERCEL_GIT_COMMIT_SHA ? { "av01-revision": process.env.VERCEL_GIT_COMMIT_SHA } : {},
  description:
    "Play six original tracks, paste a direct audio link or open your own music. Turn sound into a film with five reactive scenes and an editable timeline.",
  applicationName: "AV/01 Audio Visualizer",
  keywords: [
    "audio visualizer",
    "music visualizer",
    "Web Audio",
    "real-time graphics",
    "audio reactive",
    "creative coding",
  ],
  authors: [{ name: "Audio Visualizer" }],
  category: "music",
  openGraph: {
    title: "AV/01 — Five views. One signal.",
    description: "Play your music, choreograph five reactive scenes and render a film on your device.",
    type: "website",
    images: [{
      url: "/av01-prism.png",
      width: 1586,
      height: 992,
      alt: "Undertow playing in AV/01 with a violet and blue shell of particles",
    }],
  },
};

export const viewport: Viewport = {
  colorScheme: "dark",
  themeColor: BRAND_PIGMENTS.background,
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${display.variable} ${mono.variable}`}>
      <body>{children}</body>
    </html>
  );
}
