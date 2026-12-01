"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { allocateSeats, canonicalDietLabel, priorityOrder, type GuestSnapshot, type RsvpState } from "@/lib/allocate";
import { formatFinalReport } from "@/lib/report";
import type { RunView } from "@/lib/runs";

type View = NonNullable<RunView>;
type G = View["guests"][number];
type A = View["activity"][number];

const TZ = "Asia/Kolkata";
const timeOnly = (iso: string | number) =>
  new Intl.DateTimeFormat("en-IN", { timeZone: TZ, hour: "numeric", minute: "2-digit", hour12: true }).format(new Date(iso));
const dayTime = (iso: string | number) =>
  new Intl.DateTimeFormat("en-IN", { timeZone: TZ, day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true }).format(new Date(iso));

function plural(n: number, one: string, many = `${one}s`) {
  return `${n} ${n === 1 ? one : many}`;
}

function useNow(intervalMs = 1000) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(t);
  }, [intervalMs]);
  return now;
}

function remaining(ms: number) {
  if (ms <= 0) return "0:00";
  const s = Math.floor(ms / 1000);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}` : `${m}:${String(sec).padStart(2, "0")}`;
}

/* ---------------- guest labels in the trade's words ---------------- */

function liveState(g: G): { label: string; tone: "" | "pos" | "neg" | "warn" } {
  if (g.bounced) return { label: "Email bounced", tone: "neg" };
  switch (g.rsvpState as RsvpState) {
    case "attending":
      return { label: g.plusOnes ? `Coming +${g.plusOnes}` : "Coming", tone: "pos" };
    case "declined":
      return { label: "Declined", tone: "" };
    case "unclear":
      return { label: "Asked to clarify", tone: "warn" };
    case "clarify_unclear":
      return { label: "Still unclear", tone: "warn" };
    default:
      if (!g.invited) return { label: g.inviteError ? "Invite failed" : "Sending invite", tone: g.inviteError ? "neg" : "" };
      return { label: "Awaiting reply", tone: g.vip ? "warn" : "" };
  }
}

function finalState(g: G): { label: string; tone: "" | "pos" | "neg" | "warn" } {
  switch (g.finalStatus) {
    case "ATTENDING":
      return { label: "Attending", tone: "pos" };
    case "WAITLISTED":
      return { label: "Waitlisted", tone: "warn" };
    case "NO_REPLY":
      return { label: g.vip ? "No reply · escalated" : "No reply", tone: g.vip ? "neg" : "" };
    default:
      return { label: "Declined", tone: "" };
  }
}

function emailsSummary(g: G) {
  const parts: string[] = [];
  if (g.invited) parts.push("invite");
  if (g.remindersSent) parts.push(plural(g.remindersSent, "reminder"));
  if (g.clarificationSent) parts.push("clarification");
  return parts.length ? parts.join(", ") : "none yet";
}

/* ---------------- activity in words ---------------- */

const OUT_LABEL: Record<string, string> = {
  invite: "Invite sent",
  reminder: "Reminder sent",
  clarify: "Clarifying question sent",
  waitlist: "Waitlist notice sent",
  escalation: "Escalation emailed to host",
  final: "Final headcount emailed to host",
};
const IN_LABEL: Record<string, string> = {
  reply: "Reply received",
  auto_reply: "Auto-reply ignored",
  bounce: "Email bounced",
  late: "Late reply ignored (window closed)",
  ignored: "Unrelated email ignored",
};

type ParsedLike = {
  attendance?: string;
  plusOnes?: number | null;
  dietary?: { label: string; count: number }[];
  optOut?: boolean;
  source?: string;
  decision?: { kind: string; reason?: string; plusOnes?: number };
};

function readAs(p: ParsedLike | null): string | null {
  if (!p?.decision) return null;
  const d = p.decision;
  const bits: string[] = [];
  if (d.kind === "attending") bits.push(d.plusOnes ? `coming +${d.plusOnes}` : "coming alone");
  else if (d.kind === "declined") bits.push("not coming");
  else bits.push(d.reason === "plus_ones" ? "coming, number of guests unclear" : "unclear");
  const diet = (p.dietary ?? []).map((x) => `${canonicalDietLabel(x.label) || x.label} ×${x.count}`).filter(Boolean);
  if (diet.length) bits.push(diet.join(", "));
  if (p.optOut) bits.push("asked not to be emailed");
  return `Read as ${bits.join("; ")}${p.source === "fallback" ? " (keyword rules)" : ""}.`;
}

/* ---------------- component ---------------- */

export function RunDashboard({ initial }: { initial: View }) {
  const [view, setView] = useState<View>(initial);
  const [checking, setChecking] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const now = useNow();
  const { run } = view;
  const live = run.status === "active" || run.status === "closing";

  const refresh = useCallback(async () => {
    try {
      const res = await fetch(`/api/runs/${run.id}`, { cache: "no-store" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      setView(await res.json());
      setLoadError(null);
    } catch {
      setLoadError("Couldn’t refresh just now; showing the last loaded data.");
    }
  }, [run.id]);

  const checkNow = useCallback(async () => {
    setChecking(true);
    try {
      await fetch(`/api/runs/${run.id}/tick`, { method: "POST" });
    } catch {}
    await refresh();
    setChecking(false);
  }, [run.id, refresh]);

  // Live: refresh every 10 s, and nudge the engine every 30 s (safe: the server locks each run).
  useEffect(() => {
    if (!live) return;
    const r = setInterval(refresh, 10_000);
    const t = setInterval(() => {
      fetch(`/api/runs/${run.id}/tick`, { method: "POST" }).catch(() => {});
    }, 30_000);
    return () => {
      clearInterval(r);
      clearInterval(t);
    };
  }, [live, refresh, run.id]);

  // When the clock passes the close, ask the engine to finish straight away.
  const closesAtMs = new Date(run.closesAt).getTime();
  const pastClose = now !== null && now >= closesAtMs;
  useEffect(() => {
    if (live && pastClose) checkNow();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pastClose]);

  /* seat plan: the final allocation once closed, otherwise a live projection using the same rules */
  const plan = useMemo(() => {
    const snaps: GuestSnapshot[] = view.guests.map((g, i) => ({
      guestId: g.guestId,
      name: g.name,
      vip: g.vip,
      rowOrder: i,
      rsvpState: g.rsvpState as RsvpState,
      plusOnes: g.plusOnes,
      dietary: g.dietary ?? [],
      decidedAt: g.decidedAt ? new Date(g.decidedAt).getTime() : null,
    }));
    const allocation = allocateSeats(snaps, run.venueCapacity);
    const counts = new Map(allocation.outcomes.map((o) => [o.guestId, o.count]));
    const seatedParties = snaps
      .filter((s) => (counts.get(s.guestId) ?? 0) > 0)
      .sort(priorityOrder)
      .map((s) => ({ guestId: s.guestId, vip: s.vip, size: counts.get(s.guestId)! }));
    const overflow = snaps.filter((s) => s.rsvpState === "attending" && !counts.get(s.guestId));
    return { allocation, seatedParties, overflow, report: formatFinalReport(allocation) };
  }, [view.guests, run.venueCapacity]);

  const closed = run.status === "closed";
  const seatsTaken = closed ? (run.totalHeadcount ?? plan.allocation.totalHeadcount) : plan.allocation.totalHeadcount;
  const pending = view.guests.filter((g) => g.rsvpState === "pending");
  const pendingVip = pending.filter((g) => g.vip);
  const unclear = view.guests.filter((g) => g.rsvpState === "unclear");
  const declined = view.guests.filter((g) => g.rsvpState === "declined" || g.rsvpState === "clarify_unclear");
  const waitlistedFinal = view.guests.filter((g) => g.finalStatus === "WAITLISTED");
  const escalated = view.guests.filter((g) => g.finalStatus === "NO_REPLY" && g.vip);

  const finding = closed
    ? `Final headcount of ${seatsTaken} sent to the host${run.finalSentAt ? ` at ${timeOnly(run.finalSentAt)}` : ""}. ${plural(waitlistedFinal.length, "guest")} waitlisted, ${plural(escalated.length, "VIP escalation")}.`
    : `${seatsTaken} of ${run.venueCapacity} seats confirmed so far. ${plural(pending.length, "guest")} still to reply${
        pendingVip.length ? `, ${plural(pendingVip.length, "VIP")} among them` : ""
      }${unclear.length ? `; ${unclear.length} asked to clarify` : ""}.${
        plan.overflow.length ? ` ${plural(plan.overflow.length, "party", "parties")} would be waitlisted if it closed now.` : ""
      }`;

  const dietLine = plan.allocation.dietary.length
    ? plan.allocation.dietary.map((d, i) => (
        <span key={d.label} style={{ whiteSpace: "nowrap" }}>
          {i > 0 ? " · " : ""}
          <b>{d.label}</b> {d.count}
        </span>
      ))
    : null;

  /* the run clock */
  const startMs = new Date(run.startedAt).getTime();
  const gapMs = run.reminderGapMinutes * 60_000;
  const sentOf = (kind: string) => view.activity.filter((a) => a.direction === "out" && a.kind === kind && !a.error).length;
  const t = now ?? startMs;
  const steps = [
    {
      name: "Invites",
      at: startMs,
      sub: `${view.counts.invited} of ${view.counts.guests} sent`,
      state: view.counts.invited > 0 ? "done" : "next",
    },
    ...[1, 2].map((n) => {
      const at = startMs + n * gapMs;
      const fits = at < closesAtMs;
      const sent = view.activity.filter((a) => a.kind === "reminder" && !a.error).length;
      return {
        name: `Reminder ${n}`,
        at,
        sub: !fits ? "Doesn’t fit before the window closes" : t >= at ? (n === 1 ? `Sent to guests who hadn’t replied (${sent} total)` : "Sent to anyone still silent") : "To guests who haven’t replied",
        state: !fits ? "skip" : t >= at ? "done" : "next",
      };
    }),
    {
      name: "Window closes",
      at: closesAtMs,
      sub: "Seats are allocated, waitlist told",
      state: closed || t >= closesAtMs ? "done" : "next",
    },
    {
      name: "Final headcount to host",
      at: run.finalSentAt ? new Date(run.finalSentAt).getTime() : closesAtMs,
      sub: run.finalSentAt ? `Sent${escalated.length ? `, after ${plural(escalated.length, "escalation")}` : ""}` : "One email, plus an ESCALATION per silent VIP",
      state: run.finalSentAt ? "done" : "next",
    },
  ];
  const firstNext = steps.findIndex((s) => s.state === "next");

  const sortedGuests = view.guests;
  const [showAll, setShowAll] = useState(false);
  const feed = showAll ? view.activity : view.activity.slice(0, 6);

  return (
    <>
      <nav className="crumbs" aria-label="Breadcrumb">
        <Link href="/">Events</Link>
        <span aria-hidden="true">/</span>
        <span className="num">{run.eventId}</span>
      </nav>
      <div className="title-row">
        <div>
          <div className="title-line">
            <h1 className="title">{run.eventName}</h1>
            <span className={`pill${live ? " pos" : ""}`}>
              {run.status === "active" ? "Collecting replies" : run.status === "closing" ? "Closing" : "Closed · report sent"}
            </span>
          </div>
          <p className="lede">{finding}</p>
        </div>
        <div className="title-actions">
          <span className="stamp">
            {run.lastPolledAt ? `Inbox checked ${timeOnly(run.lastPolledAt)}` : "Inbox not checked yet"}
          </span>
          {live && (
            <button type="button" className="btn" onClick={checkNow} disabled={checking}>
              <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
                <path d="M13.5 8a5.5 5.5 0 1 1-1.6-3.9M13.5 2.5v3h-3" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              {checking ? "Checking…" : "Check replies now"}
            </button>
          )}
        </div>
      </div>

      {(loadError || run.lastError || run.warnings.length > 0) && (
        <div className="notice notice-warn" role="status">
          {loadError && <p>{loadError}</p>}
          {run.lastError && <p>{run.lastError}</p>}
          {run.warnings.map((w) => (
            <p key={w.code + w.message}>{w.message}</p>
          ))}
        </div>
      )}

      <div className="grid">
        {/* the screen's question: how many seats are confirmed? */}
        <section className="panel span-8" aria-labelledby="seats-h">
          <div className="panel-head">
            <h2 id="seats-h" className="panel-title">
              Seats
            </h2>
            <span className="panel-meta">{closed ? "Final allocation" : "If the window closed now"}</span>
          </div>
          <div className="seat-figure">
            <span className="big num">{seatsTaken}</span>
            <span className="of num">of {run.venueCapacity} seats, plus-ones included</span>
          </div>
          <SeatGrid capacity={run.venueCapacity} parties={plan.seatedParties} />
          <div className="seat-key" aria-hidden="true">
            <span>
              <i style={{ background: "var(--accent-ink)" }} />
              VIP
            </span>
            <span>
              <i style={{ background: "var(--accent)" }} />
              Guest
            </span>
            <span>
              <i style={{ background: "var(--accent-track)" }} />
              Plus-one
            </span>
            <span>
              <i style={{ background: "var(--raised)", boxShadow: "inset 0 0 0 1px var(--border)" }} />
              Free seat
            </span>
          </div>
          {plan.overflow.length > 0 && (
            <p className="overflow">
              {closed ? "Waitlisted" : "Would be waitlisted"}:{" "}
              {plan.overflow.map((o) => `${o.guestId} (party of ${1 + o.plusOnes})`).join(", ")}. VIPs are seated first, then by reply time.
            </p>
          )}
          <div className="seat-facts">
            <div>
              <p className="fact-label">Said yes</p>
              <p className="fact-value">{view.counts.attending}</p>
              <p className="fact-sub">{closed ? `${waitlistedFinal.length} of them waitlisted` : "guests, before seating"}</p>
            </div>
            <div>
              <p className="fact-label">{closed ? "Never replied" : "Awaiting reply"}</p>
              <p className="fact-value">{pending.length}</p>
              <p className="fact-sub">{pendingVip.length ? `${plural(pendingVip.length, "VIP")} among them` : "no VIPs among them"}</p>
            </div>
            <div>
              <p className="fact-label">Unclear</p>
              <p className="fact-value">{view.counts.unclear}</p>
              <p className="fact-sub">one clarification each</p>
            </div>
            <div>
              <p className="fact-label">Declined</p>
              <p className="fact-value">{declined.length}</p>
              <p className="fact-sub">never emailed again</p>
            </div>
          </div>
          <p className="diet">{dietLine ? <>Dietary needs among seated guests: {dietLine}</> : "No dietary needs among seated guests yet."}</p>
        </section>

        {/* when does it close, and what happens next? */}
        <section className="panel span-4" aria-labelledby="window-h">
          <div className="panel-head">
            <h2 id="window-h" className="panel-title">
              RSVP window
            </h2>
            <span className="panel-meta num">{run.rsvpWindowMinutes} min</span>
          </div>
          <p className="countdown">{closed ? "Closed" : now === null ? "—" : remaining(closesAtMs - now)}</p>
          <p className="countdown-sub">{closed ? `at ${dayTime(run.closesAt)} IST` : `left · closes ${dayTime(run.closesAt)} IST`}</p>
          <ol className="clock">
            {steps.map((s, i) => (
              <li key={s.name} className={`step ${s.state === "next" && i !== firstNext ? "" : s.state}`}>
                <span className="step-mark" aria-hidden="true" />
                <span>
                  <span className="step-name" style={{ display: "block" }}>
                    {s.name}
                  </span>
                  <span className="step-sub" style={{ display: "block" }}>
                    {s.sub}
                  </span>
                </span>
                <span className="step-time">{timeOnly(s.at)}</span>
              </li>
            ))}
          </ol>
        </section>

        <section className="panel span-12" aria-labelledby="guests-h">
          <div className="panel-head">
            <h2 id="guests-h" className="panel-title">
              Guests
            </h2>
            <span className="panel-meta num">
              {view.counts.guests} invited · {view.counts.vip} VIP · reminder gap {run.reminderGapMinutes} min
            </span>
          </div>
          <div className="table-wrap">
            <table className="responsive-table">
              <thead>
                <tr>
                  <th>Guest</th>
                  <th>{closed ? "Final status" : "Reply"}</th>
                  <th className="num">Seats</th>
                  <th>Dietary</th>
                  <th>Emails sent</th>
                  <th className="num">Replied</th>
                </tr>
              </thead>
              <tbody>
                {sortedGuests.map((g) => {
                  const st = closed && g.finalStatus ? finalState(g) : liveState(g);
                  const seats = closed ? (g.finalCount ?? 0) : g.rsvpState === "attending" ? 1 + g.plusOnes : 0;
                  return (
                    <tr key={g.guestId}>
                      <td>
                        <span className="cell-main">
                          {g.name || "No name"} <span className="cell-id">{g.guestId}</span>
                        </span>
                        <span className="cell-sub" style={{ display: "block" }}>
                          {g.email}
                        </span>
                        {(g.vip || g.optedOut) && (
                          <span className="flags">
                            {g.vip && <span className="pill vip">VIP</span>}
                            {g.optedOut && <span className="pill">Asked not to be emailed</span>}
                          </span>
                        )}
                      </td>
                      <td data-label="Status:">
                        <span className={`pill ${st.tone}`}>{st.label}</span>
                      </td>
                      <td className="num" data-label="Seats:">
                        {seats}
                      </td>
                      <td data-label="Dietary:">
                        {g.dietary?.length ? (
                          g.dietary.map((d) => `${canonicalDietLabel(d.label) || d.label}${d.count > 1 ? ` ×${d.count}` : ""}`).join(", ")
                        ) : (
                          <span className="dash">—</span>
                        )}
                      </td>
                      <td data-label="Emails:" className="muted">
                        {emailsSummary(g)}
                      </td>
                      <td className="num muted" data-label="Replied:">
                        {g.decidedAt ? timeOnly(g.decidedAt) : <span className="dash">—</span>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>

        <section className="panel span-7" aria-labelledby="activity-h">
          <div className="panel-head">
            <h2 id="activity-h" className="panel-title">
              Email activity
            </h2>
            <span className="panel-meta num">{view.activity.length ? `${view.activity.length} emails, newest first` : ""}</span>
          </div>
          {feed.length === 0 ? (
            <p className="empty">No emails yet. Invites go out within a minute of the upload.</p>
          ) : (
            <>
              <ol className="feed">
                {feed.map((a) => (
                  <FeedRow key={a.id} a={a} />
                ))}
              </ol>
              {view.activity.length > 6 && (
                <button type="button" className="btn-text btn" style={{ marginTop: 12 }} onClick={() => setShowAll((v) => !v)}>
                  {showAll ? "Show fewer" : `Show all ${view.activity.length}`}
                </button>
              )}
            </>
          )}
        </section>

        <section className="panel span-5" aria-labelledby="report-h">
          <div className="panel-head">
            <h2 id="report-h" className="panel-title">
              {closed ? "Final headcount" : "Report preview"}
            </h2>
            {closed && view.finalReport && <CopyButton text={view.finalReport} />}
          </div>
          <pre className="report" aria-label={closed ? "Final headcount email body" : "Preview of the final headcount"}>
            {closed && view.finalReport ? view.finalReport : plan.report}
          </pre>
          <p className="report-note">
            {closed
              ? `Emailed to the host (${run.hostEmail}) with the subject “[${run.eventId}] Final headcount”.`
              : `Sent once to the host (${run.hostEmail}) when the window closes, as “[${run.eventId}] Final headcount”. It may change as replies come in.`}
          </p>
        </section>
      </div>
    </>
  );
}

function SeatGrid({ capacity, parties }: { capacity: number; parties: { guestId: string; vip: boolean; size: number }[] }) {
  const cells: { cls: string; title: string }[] = [];
  for (const p of parties) {
    cells.push({ cls: `seat taken${p.vip ? " vip" : ""}`, title: `${p.guestId}${p.vip ? " (VIP)" : ""}` });
    for (let i = 1; i < p.size; i++) cells.push({ cls: "seat taken plus", title: `${p.guestId} plus-one` });
  }
  const shown = Math.min(capacity, 600);
  while (cells.length < shown) cells.push({ cls: "seat", title: "Free seat" });
  return (
    <div className={`seats${capacity > 160 ? " dense" : capacity <= 40 ? " roomy" : ""}`} role="img" aria-label={`${cells.filter((c) => c.cls !== "seat").length} of ${capacity} seats taken`}>
      {cells.slice(0, shown).map((c, i) => (
        <span key={i} className={c.cls} title={c.title} />
      ))}
    </div>
  );
}

function FeedRow({ a }: { a: A }) {
  const label = (a.direction === "out" ? OUT_LABEL[a.kind] : IN_LABEL[a.kind]) ?? a.kind;
  const read = a.kind === "reply" ? readAs(a.parsed as ParsedLike) : null;
  return (
    <li className="feed-row">
      <span className="feed-time">{timeOnly(a.at)}</span>
      <span>
        <span className="feed-what" style={{ display: "block" }}>
          {a.error ? `${label.replace(" sent", "")} failed` : label}
          {a.guestId ? ` · ${a.guestId}` : ""}
        </span>
        {a.error ? (
          <span className="feed-text feed-error" style={{ display: "block" }}>
            {a.error.slice(0, 160)}
          </span>
        ) : a.direction === "in" && a.body ? (
          <span className="feed-text" style={{ display: "block" }}>
            <q>{a.body.length > 160 ? `${a.body.slice(0, 160)}…` : a.body}</q>
            {read ? ` ${read}` : ""}
          </span>
        ) : a.subject ? (
          <span className="feed-text" style={{ display: "block" }}>
            {a.subject}
          </span>
        ) : null}
      </span>
      <span className={`pill${a.direction === "in" ? " pos" : ""}`}>{a.direction === "in" ? "In" : "Out"}</span>
    </li>
  );
}

function CopyButton({ text }: { text: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      className="btn"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setDone(true);
          setTimeout(() => setDone(false), 1600);
        } catch {}
      }}
    >
      {done ? "Copied" : "Copy"}
    </button>
  );
}
