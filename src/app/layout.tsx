import type { Metadata, Viewport } from "next";
import {
  DM_Sans,
  Inter,
  JetBrains_Mono,
  Manrope,
} from "next/font/google";
import "./globals.css";
import "./components.css";
import "./mobile-design-system.css";
import "./dashboard-design.css";
import "./country-design.css";
import "./agents-design.css";
import "./works-design.css";
import "./payment-design.css";
import "./management-design.css";
import "./pipeline-design.css";
import "./country-pipeline-design.css";
import "./directory-design.css";
import "./interview-design.css";
import "./candidate-create-design.css";
import "./modal-design.css";
import "./agent-detail-design.css";
import "./action-buttons.css";
import "./agent-portal-design.css";
import "./cv-design.css";
import "./passport-handover-design.css";
import "./mofa-design.css";
import "./mobile-fixes.css";
import "./mobile-tables.css";
import { Toaster } from "sonner";
import { Providers } from "@/components/layout/providers";
import { BrandProvider } from "@/components/layout/brand-provider";
import { loadBrandSettings } from "@/lib/settings-server";
import { connection } from "next/server";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });

const dmSans = DM_Sans({
  subsets: ["latin"],
  variable: "--font-dm-sans",
  display: "swap",
});

const manrope = Manrope({
  subsets: ["latin"],
  variable: "--font-manrope",
  display: "swap",
});

const jetBrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-jetbrains-mono",
  display: "swap",
});

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 5,
};

export async function generateMetadata(): Promise<Metadata> {
  await connection(); // read General Settings per request, never bake them in at build time
  const brand = await loadBrandSettings();
  return {
    title: {
      default: `${brand.softwareName} | ${brand.softwareSubtitle}`,
      template: `%s | ${brand.softwareName}`,
    },
    description: "Recruitment and overseas employment management system",
    icons: brand.logoUrl
      ? { icon: "/brand-icon", shortcut: "/brand-icon", apple: "/brand-icon" }
      : {
          icon: [
            { url: "/favicon.svg", type: "image/svg+xml" },
            { url: "/favicon.png", type: "image/png" },
            { url: "/icon.png", type: "image/png" },
          ],
          shortcut: "/favicon.png",
          apple: "/apple-touch-icon.png",
        },
  };
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  await connection();
  const brand = await loadBrandSettings();
  return (
    <html
      lang="en"
      className={`${dmSans.variable} ${manrope.variable} ${jetBrainsMono.variable} ${inter.variable}`}
      suppressHydrationWarning
    >
      <head>
        {/* Browser security extensions (e.g. Bitdefender) inject `bis_skin_checked` into every <div> before React
            hydrates, which triggers a hydration mismatch. Strip it as it appears; it is not part of the app markup. */}
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(){var A='bis_skin_checked';function c(n){if(n.nodeType===1){if(n.hasAttribute(A))n.removeAttribute(A);var l=n.querySelectorAll('['+A+']');for(var i=0;i<l.length;i++)l[i].removeAttribute(A);}}new MutationObserver(function(m){for(var i=0;i<m.length;i++){var r=m[i];if(r.type==='attributes')c(r.target);else for(var j=0;j<r.addedNodes.length;j++)c(r.addedNodes[j]);}}).observe(document,{attributes:true,attributeFilter:[A],subtree:true,childList:true});c(document.documentElement);})();`,
          }}
        />
      </head>
      <body className={dmSans.className} suppressHydrationWarning>
        <Providers>
          <BrandProvider brand={brand}>{children}</BrandProvider>
        </Providers>
        <Toaster richColors position="top-center" closeButton duration={4000} />
      </body>
    </html>
  );
}
