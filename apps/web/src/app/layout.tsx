import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "@fontsource-variable/playfair-display";
import "@fontsource-variable/plus-jakarta-sans";
import "./globals.css";
import { ConnectionPill } from "@/components/connection-pill";

export const metadata: Metadata = {
  title: { default: "Studyverse: Study Together. Grow Together.", template: "%s | Studyverse" },
  description:
    "A quiet virtual library where students study together on camera, share a timer, and keep a streak. ₹5 a month.",
  manifest: "/manifest.webmanifest",
  applicationName: "Studyverse",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#2C1E1A",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <ConnectionPill />
        {children}
      </body>
    </html>
  );
}
