"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export type NavRun = { id: string; eventId: string; eventName: string; status: string; closesAt: string };

const fmtTime = (iso: string) =>
  new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true }).format(
    new Date(iso),
  );

export function Nav({ runs, health }: { runs: NavRun[]; health: { gmail: boolean; ai: boolean; db: boolean } }) {
  const path = usePathname();
  // On the phone the nav lives in a <details> sheet; close it once a link is chosen.
  const close = (e: React.MouseEvent) => (e.currentTarget as HTMLElement).closest("details")?.removeAttribute("open");
  return (
    <>
      <nav aria-label="Main">
        <Link href="/" onClick={close} className="nav-item" aria-current={path === "/" ? "page" : undefined}>
          <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
            <path d="M8 2v8M4.5 5.5 8 2l3.5 3.5M2.5 10.5v3h11v-3" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          New guest list
        </Link>
      </nav>
      <div className="nav-group">
        <p className="nav-label">Recent events</p>
        {runs.length === 0 ? (
          <p className="nav-empty">No guest lists uploaded yet.</p>
        ) : (
          <ul>
            {runs.map((r) => {
              const live = r.status === "active" || r.status === "closing";
              return (
                <li key={r.id}>
                  <Link href={`/runs/${r.id}`} onClick={close} className="nav-item nav-run" aria-current={path === `/runs/${r.id}` ? "page" : undefined}>
                    <span className={`dot${live ? " live" : ""}`} aria-hidden="true" />
                    <span className="nav-run-name">
                      {r.eventId} · {r.eventName}
                    </span>
                    <span className="nav-run-meta">{live ? `Closes ${fmtTime(r.closesAt)}` : `Closed ${fmtTime(r.closesAt)}`}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </div>
      <div className="sidebar-foot">
        <p className={health.gmail ? "ok" : "bad"}>{health.gmail ? "Gmail connected" : "Gmail not connected"}</p>
        <p>{health.ai ? "Replies read by Gemini" : "Replies read by keyword rules"}</p>
        <p>Reports go to the host only</p>
      </div>
    </>
  );
}
