import type { Metadata, Viewport } from "next";
import { DM_Sans } from "next/font/google";
import "./globals.css";
import { Brand } from "@/components/Brand";
import { Nav, type NavRun } from "@/components/Nav";
import { listRecentRuns } from "@/lib/runs";
import { gmailConfigured } from "@/lib/gmail";

const dmSans = DM_Sans({ subsets: ["latin"], weight: ["400", "500", "600", "700"], variable: "--font-dm-sans", display: "swap" });

export const metadata: Metadata = {
  title: "Basil & Brass RSVP desk",
  description: "Upload an event's guest list. Guests are emailed, chased and counted, and the host gets the final headcount by email.",
};

export const viewport: Viewport = { themeColor: "#f7f9f7" };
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
  const health = {
    gmail: gmailConfigured(),
    ai: Boolean(process.env.GOOGLE_GENERATIVE_AI_API_KEY),
    db: Boolean(process.env.DATABASE_URL || process.env.POSTGRES_URL),
  };
  return (
    <html lang="en-IN" className={dmSans.variable}>
      <body>
        <a className="skip" href="#main">
          Skip to content
        </a>
        <div className="app">
          <aside className="sidebar">
            <Brand />
            <Nav runs={runs} health={health} />
          </aside>
          <div>
            <header className="mobilebar">
              <Brand />
              <details>
                <summary aria-label="Open menu">
                  <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
                    <path d="M3 6h14M3 10h14M3 14h14" strokeLinecap="round" />
                  </svg>
                </summary>
                <div className="sheet">
                  <Nav runs={runs} health={health} />
                </div>
              </details>
            </header>
            <main id="main" className="canvas" tabIndex={-1}>
              <div className="canvas-inner">{children}</div>
            </main>
          </div>
        </div>
      </body>
    </html>
  );
}
