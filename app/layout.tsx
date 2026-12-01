import type { Metadata, Viewport } from "next";
import Link from "next/link";
import { Instrument_Sans, Instrument_Serif } from "next/font/google";
import "./globals.css";
import { Brand } from "@/components/Brand";
import { PhoneNav, TopNav, type NavRun } from "@/components/Nav";
import { listRecentRuns } from "@/lib/runs";
import { gmailConfigured } from "@/lib/gmail";

const sans = Instrument_Sans({ subsets: ["latin"], weight: ["400", "500", "600"], variable: "--font-sans", display: "swap" });
const serif = Instrument_Serif({ subsets: ["latin"], weight: "400", variable: "--font-serif", display: "swap" });

export const metadata: Metadata = {
  title: "Basil & Brass RSVP desk",
  description: "Upload an event's guest list. Guests are emailed, chased and counted, and the host gets the final headcount by email.",
};

export const viewport: Viewport = { themeColor: "#ffffff" };
export const dynamic = "force-dynamic";

async function loadNav(): Promise<NavRun[]> {
  try {
    return await listRecentRuns(8);
  } catch {
    return [];
  }
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const runs = await loadNav();
  const gmail = gmailConfigured();
  const ai = Boolean(process.env.GOOGLE_GENERATIVE_AI_API_KEY);
  return (
    <html lang="en-IN" className={`${sans.variable} ${serif.variable}`}>
      <body>
        <a className="skip" href="#main">
          Skip to content
        </a>
        <header className="topbar">
          <div className="col topbar-inner">
            <Brand />
            <TopNav runs={runs} />
            <PhoneNav runs={runs} />
          </div>
        </header>
        <main id="main" className="col canvas" tabIndex={-1}>
          {children}
        </main>
        <footer className="col footer">
          <div className="footer-inner">
            <p>
              <span className={gmail ? "ok" : "bad"}>{gmail ? "Gmail connected" : "Gmail not connected"}</span>
              {" · "}
              {ai ? "Replies read by Gemini" : "Replies read by keyword rules"}
              {" · "}Reports go to the host only, never the caterer
            </p>
            <p>
              <Link href="/privacy">Privacy</Link>
            </p>
          </div>
        </footer>
      </body>
    </html>
  );
}
