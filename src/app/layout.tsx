import type { Metadata } from "next";
import { Schibsted_Grotesk } from "next/font/google";
import "./globals.css";
import { Nav } from "@/components/Nav";

// Stand-in for the fund's licensed Sharp Grotesk (see tokens.css).
const standin = Schibsted_Grotesk({ subsets: ["latin"], weight: ["400", "500", "600", "700"], variable: "--font-standin", display: "swap" });

export const metadata: Metadata = {
  title: "Screening | All In Capital",
  description: "Inbound application screening for All In Capital. The system makes the case and shows its work; people decide.",
  icons: { icon: "/favicon-32x32.png" },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={standin.variable}>
      <body>
        <Nav />
        {children}
        <footer className="site-footer">
          All In Capital · Screening desk · The system suggests; a person decides every outcome.
        </footer>
      </body>
    </html>
  );
}
