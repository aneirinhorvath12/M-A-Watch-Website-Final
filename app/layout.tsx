import type { Metadata } from "next";
import { SiteChrome } from "@/components/site/site-chrome";
import {
  getPublicApplicationsOpen,
  getPublishedSiteContact,
} from "@/lib/public-content";
import { isTrainingVisible } from "@/lib/training-visibility";
import "./globals.css";
import "./public-site.css";

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? "https://mawatch.org"),
  title: {
    default: "M&A Watch | Student-led M&A research",
    template: "%s | M&A Watch",
  },
  description:
    "Student-led research on mergers and acquisitions, covering finance, law and global markets.",
  applicationName: "M&A Watch",
  keywords: [
    "mergers and acquisitions",
    "M&A research",
    "student finance society",
    "corporate law",
    "markets",
  ],
  authors: [{ name: "M&A Watch" }],
  creator: "M&A Watch",
  openGraph: {
    type: "website",
    siteName: "M&A Watch",
    title: "M&A Watch | Student-led M&A research",
    description:
      "Student-led research on mergers and acquisitions, covering finance, law and global markets.",
    images: [
      {
        url: "/og.png",
        width: 1731,
        height: 909,
        alt: "M&A Watch — Student-led deal intelligence",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "M&A Watch | Student-led M&A research",
    description:
      "Student-led research on mergers and acquisitions, covering finance, law and global markets.",
    images: ["/og.png"],
  },
  icons: {
    icon: [{ url: "/brand/logo-black-mark.png", type: "image/png" }],
    shortcut: "/brand/logo-black-mark.png",
  },
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  // Loaded on the server so the header and footer SSR output reflects the
  // published content. Each loader has a fallback for unavailable data.
  const [siteContact, applicationsOpen, trainingVisible] = await Promise.all([
    getPublishedSiteContact(),
    getPublicApplicationsOpen(),
    isTrainingVisible(),
  ]);
  return (
    <html lang="en">
      <body>
        <SiteChrome siteContact={siteContact} applicationsOpen={applicationsOpen} trainingVisible={trainingVisible}>
          {children}
        </SiteChrome>
      </body>
    </html>
  );
}
