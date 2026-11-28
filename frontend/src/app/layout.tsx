import type { Metadata, Viewport } from "next";
import { Suspense } from "react";
import { Caveat, Fraunces, JetBrains_Mono, Plus_Jakarta_Sans } from "next/font/google";
import { Providers } from "@/components/Shell";
import "./globals.css";

const jakarta = Plus_Jakarta_Sans({ variable: "--font-jakarta", subsets: ["latin"] });
const mono = JetBrains_Mono({ variable: "--font-mono-jb", subsets: ["latin"] });
const hand = Caveat({ variable: "--font-caveat", subsets: ["latin"], weight: ["600", "700"] });
const display = Fraunces({ variable: "--font-fraunces", subsets: ["latin"], axes: ["SOFT", "opsz"] });

export const metadata: Metadata = {
  title: "VerityFlow · One invoice. Many banks. Zero double-financing.",
  description: "A shared trust layer for receivables finance on Avalanche: signed verification, atomic multi-bank capacity, private by design.",
};

export const viewport: Viewport = { themeColor: "#f5f0e6" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${jakarta.variable} ${mono.variable} ${display.variable} ${hand.variable} h-full antialiased`}>
      <body className="min-h-full bg-ink font-sans text-fg">
        <Suspense fallback={null}>
          <Providers>{children}</Providers>
        </Suspense>
      </body>
    </html>
  );
}
