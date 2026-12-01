"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

export type NavRun = { id: string; eventId: string; eventName: string; status: string; closesAt: string };

const fmtTime = (iso: string) =>
  new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true }).format(
    new Date(iso),
  );

// Close whichever <details> menu holds the link once a destination is chosen.
const close = (e: React.MouseEvent) => (e.currentTarget as HTMLElement).closest("details")?.removeAttribute("open");

function RunList({ runs }: { runs: NavRun[] }) {
  const path = usePathname();
  if (runs.length === 0) return <p className="menu-empty">No guest lists uploaded yet.</p>;
  return (
    <ul>
      {runs.map((r) => {
        const live = r.status === "active" || r.status === "closing";
        return (
          <li key={r.id}>
            <Link href={`/runs/${r.id}`} onClick={close} className="menu-item" aria-current={path === `/runs/${r.id}` ? "page" : undefined}>
              <span className={`dot${live ? " live" : ""}`} aria-hidden="true" />
              <span className="menu-item-name">
                {r.eventName} <span className="muted">· {r.eventId}</span>
              </span>
              <span className="menu-item-meta">{live ? `Collecting replies · closes ${fmtTime(r.closesAt)}` : `Report sent · ${fmtTime(r.closesAt)}`}</span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

const Chevron = () => (
  <svg viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
    <path d="M3 5.5 7 9.5l4-4" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

/** Desktop: a "Recent events" menu and the one primary action. */
export function TopNav({ runs }: { runs: NavRun[] }) {
  const path = usePathname();
  const ref = useRef<HTMLDetailsElement>(null);
  // A menu closes on a click outside it or on Escape, like any native menu.
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (ref.current?.open && !ref.current.contains(e.target as Node)) ref.current.open = false;
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && ref.current?.open) {
        ref.current.open = false;
        ref.current.querySelector("summary")?.focus();
      }
    };
    document.addEventListener("click", onClick);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("click", onClick);
      document.removeEventListener("keydown", onKey);
    };
  }, []);
  return (
    <nav className="topnav" aria-label="Main">
      <details className="menu" ref={ref}>
        <summary>
          Recent events <Chevron />
        </summary>
        <div className="menu-panel">
          <RunList runs={runs} />
        </div>
      </details>
      <Link href="/" onClick={close} className="btn btn-primary" aria-current={path === "/" ? "page" : undefined}>
        New guest list
      </Link>
    </nav>
  );
}

/** Phone: one menu button that opens a full-screen sheet. */
export function PhoneNav({ runs }: { runs: NavRun[] }) {
  return (
    <details className="phone-menu">
      <summary aria-label="Open menu">
        <svg width="22" height="22" viewBox="0 0 22 22" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
          <path d="M4 7h14M4 11h14M4 15h14" strokeLinecap="round" />
        </svg>
      </summary>
      <div className="phone-sheet">
        <Link href="/" onClick={close} className="btn btn-primary">
          New guest list
        </Link>
        <p className="panel-title" style={{ margin: "8px 0 8px 12px" }}>
          Recent events
        </p>
        <RunList runs={runs} />
      </div>
    </details>
  );
}
