"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { allocateSeats, canonicalDietLabel, priorityOrder, type GuestSnapshot, type RsvpState } from "@/lib/allocate";
import { formatFinalReport } from "@/lib/report";
import type { RunView } from "@/lib/runs";

type View = NonNullable<RunView>;
type G = View["guests"][number];
type A = View["activity"][number];
type Tone = "" | "pos" | "neg" | "warn";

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
    // The first tick runs right after mount, so the server render and the first client render match.
    const first = setTimeout(() => setNow(Date.now()), 0);
    const t = setInterval(() => setNow(Date.now()), intervalMs);
    return () => {
      clearTimeout(first);
      clearInterval(t);
    };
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

/* ---------------- one vocabulary for a guest ----------------
   While the window is open the column is "Reply" (what they said);
   after it closes it is "Final status" (the four words of the report). */

function replyState(g: G): { label: string; tone: Tone } {
  if (g.bounced) return { label: "Email bounced", tone: "neg" };
  switch (g.rsvpState as RsvpState) {
    case "attending":
      return { label: g.plusOnes ? `Said yes, +${g.plusOnes}` : "Said yes", tone: "pos" };
    case "declined":
      return { label: "Declined", tone: "" };
    case "unclear":
      return { label: "Asked to clarify", tone: "warn" };
    case "clarify_unclear":
      return { label: "Unclear, counts as declined", tone: "warn" };
    default:
      if (!g.invited) return { label: g.inviteError ? "Invite failed" : "Sending invite", tone: g.inviteError ? "neg" : "" };
      return { label: "Awaiting reply", tone: "" };
  }
}

function finalState(g: G): { label: string; tone: Tone } {
  switch (g.finalStatus) {
    case "ATTENDING":
      return { label: "Attending", tone: "pos" };
    case "WAITLISTED":
      return { label: "Waitlisted", tone: "warn" };
    case "NO_REPLY":
      return { label: g.vip ? "No reply, escalated" : "No reply", tone: g.vip ? "neg" : "" };
    default:
      return { label: "Declined", tone: "" };
  }
}

function emailsSummary(g: G) {
  const parts: string[] = [];
  if (g.invited) parts.push("Invite");
  if (g.remindersSent) parts.push(plural(g.remindersSent, "reminder"));
  if (g.clarificationSent) parts.push("clarification");
  return parts.length ? parts.join(", ") : "None yet";
}

/* ---------------- activity in words ---------------- */

const OUT_LABEL: Record<string, string> = {
  invite: "Invite sent",
  reminder: "Reminder sent",
  clarify: "Clarifying question sent",
  waitlist: "Waitlist notice sent",
  escalation: "Escalation emailed to the host",
  final: "Final headcount emailed to the host",
};
const IN_LABEL: Record<string, string> = {
  reply: "Reply received",
  auto_reply: "Auto-reply ignored",
  bounce: "Email bounced",
  late: "Late reply ignored, window closed",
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
  const [showAll, setShowAll] = useState(false);
  const now = useNow();
  const { run } = view;
  const live = run.status === "active" || run.status === "closing";
  const closed = run.status === "closed";

  const refresh = useCallback(async () => {
    try {
      const res = await fetch(`/api/runs/${run.id}`, { cache: "no-store" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      setView(await res.json());
      setLoadError(null);
    } catch {
      setLoadError("Couldn’t refresh just now. Showing the last loaded data.");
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
    if (live && pastClose) void Promise.resolve().then(checkNow);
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

  const seatsTaken = closed ? (run.totalHeadcount ?? plan.allocation.totalHeadcount) : plan.allocation.totalHeadcount;
  const pending = view.guests.filter((g) => g.rsvpState === "pending");
  const pendingVip = pending.filter((g) => g.vip);
  const declined = view.guests.filter((g) => g.rsvpState === "declined" || g.rsvpState === "clarify_unclear");
  const waitlistedFinal = view.guests.filter((g) => g.finalStatus === "WAITLISTED");
  const escalated = view.guests.filter((g) => g.finalStatus === "NO_REPLY" && g.vip);
  const byId = new Map(view.guests.map((g) => [g.guestId, g]));

  // The one finding, under the title.
  const finding = closed
    ? `The final headcount of ${seatsTaken} went to the host${run.finalSentAt ? ` at ${timeOnly(run.finalSentAt)}` : ""}. ${plural(waitlistedFinal.length, "guest")} waitlisted, ${plural(escalated.length, "VIP escalation")}.`
    : `${seatsTaken} of ${run.venueCapacity} seats taken so far. ${pending.length === 0 ? "Every guest has replied" : `${plural(pending.length, "guest")} still to reply${pendingVip.length ? `, ${plural(pendingVip.length, "VIP")} among them` : ""}`}.`;

  /* Needs you: everyone the host might act on, so nobody has to scan the table. */
  type Item = { key: string; who: string; why: string; tag: string; tone: Tone };
  const items: Item[] = [];
  const name = (g: G) => `${g.name || "No name"} · ${g.guestId}`;
  for (const g of view.guests) {
    if (closed) {
      if (g.finalStatus === "NO_REPLY" && g.vip)
        items.push({ key: g.guestId, who: name(g), why: `VIP who never replied, not counted. The ESCALATION email went to you at close; it is your call whether to follow up.`, tag: "Escalated", tone: "neg" });
      else if (g.finalStatus === "WAITLISTED")
        items.push({ key: g.guestId, who: name(g), why: `Said yes but the venue was full. Emailed that they are on the waitlist; you contact them if a seat opens.`, tag: "Waitlisted", tone: "warn" });
      else if (g.rsvpState === "clarify_unclear")
        items.push({ key: g.guestId, who: name(g), why: "Still unclear after one clarifying email, so counted as declined.", tag: "Unclear", tone: "warn" });
    } else {
      if (g.rsvpState === "pending" && g.vip && g.invited && !g.bounced)
        items.push({ key: g.guestId, who: name(g), why: `VIP, no reply yet${g.remindersSent ? ` after ${plural(g.remindersSent, "reminder")}` : ""}. If still silent at close, you get an ESCALATION email.`, tag: "VIP", tone: "warn" });
      else if (g.rsvpState === "unclear")
        items.push({ key: g.guestId, who: name(g), why: "Reply was unclear. One clarifying email has gone out; still unclear means not attending.", tag: "Asked to clarify", tone: "warn" });
      else if (g.rsvpState === "clarify_unclear")
        items.push({ key: g.guestId, who: name(g), why: "Still unclear after the clarifying email, so counted as declined unless they reply clearly before close.", tag: "Unclear", tone: "warn" });
    }
    if (g.bounced) items.push({ key: `${g.guestId}-b`, who: name(g), why: "Their invite bounced. Check the email address in the guest list.", tag: "Bounced", tone: "neg" });
    else if (!g.invited && g.inviteError) items.push({ key: `${g.guestId}-f`, who: name(g), why: `The invite could not be sent: ${g.inviteError.slice(0, 120)}`, tag: "Invite failed", tone: "neg" });
  }
  if (!closed)
    for (const o of plan.overflow) {
      const g = byId.get(o.guestId);
      if (g) items.push({ key: `${g.guestId}-o`, who: name(g), why: `Would be waitlisted if the window closed now (party of ${1 + o.plusOnes}). VIPs are seated first, then by reply time.`, tag: "Over capacity", tone: "warn" });
    }

  /* the run's schedule */
  const startMs = new Date(run.startedAt).getTime();
  const gapMs = run.reminderGapMinutes * 60_000;
  const t = now ?? startMs;
  const remindersOut = view.activity.filter((a) => a.kind === "reminder" && !a.error).length;
  const steps = [
    { name: "Invites", at: startMs, sub: `${view.counts.invited} of ${view.counts.guests} sent`, state: view.counts.invited > 0 ? "done" : "next" },
    ...[1, 2].map((n) => {
      const at = startMs + n * gapMs;
      const fits = at < closesAtMs;
      return {
        name: `Reminder ${n}`,
        at,
        sub: !fits ? "Doesn’t fit before the window closes" : t >= at ? (n === 1 ? `To guests who hadn’t replied · ${remindersOut} sent in all` : "To anyone still silent") : "To guests who haven’t replied",
        state: !fits ? "skip" : t >= at ? "done" : "next",
      };
    }),
    { name: "Window closes", at: closesAtMs, sub: "Seats allocated, waitlist told", state: closed || t >= closesAtMs ? "done" : "next" },
    {
      name: "Report to the host",
      at: run.finalSentAt ? new Date(run.finalSentAt).getTime() : closesAtMs,
      sub: run.finalSentAt ? `Sent${escalated.length ? `, after ${plural(escalated.length, "escalation")}` : ""}` : "One email, plus an ESCALATION per silent VIP",
      state: run.finalSentAt ? "done" : "next",
    },
  ];
  const firstNext = steps.findIndex((s) => s.state === "next");

  const feed = showAll ? view.activity : view.activity.slice(0, 6);
  const reportText = closed && view.finalReport ? view.finalReport : plan.report;

  return (
    <>
      <nav className="crumbs" aria-label="Breadcrumb">
        <Link href="/">Events</Link>
        <span aria-hidden="true">/</span>
        <span className="num">{run.eventId}</span>
      </nav>
      <div className="head" style={{ paddingTop: 0 }}>
        <div>
          <h1 className="title">{run.eventName}</h1>
          <p className="lede">{finding}</p>
        </div>
        <div className="head-actions">
          <span className="stamp">{run.lastPolledAt ? `Inbox checked ${timeOnly(run.lastPolledAt)}` : "Inbox not checked yet"}</span>
          <span className={`pill${live ? " live" : " pos"}`}>
            {run.status === "active" ? "Collecting replies" : run.status === "closing" ? "Closing now" : "Closed, report sent"}
          </span>
          {live && (
            <button type="button" className="btn btn-primary" onClick={checkNow} disabled={checking}>
              <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
                <path d="M13.5 8a5.5 5.5 0 1 1-1.6-3.9M13.5 2.5v3h-3" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              {checking ? "Checking…" : "Check replies now"}
            </button>
          )}
        </div>
      </div>

      {(loadError || run.lastError || run.warnings.length > 0) && (
        <div className="notice notice-warn" role="status" style={{ marginTop: 0, marginBottom: 16 }}>
          {loadError && <p>{loadError}</p>}
          {run.lastError && <p>{run.lastError}</p>}
          {run.warnings.map((w) => (
            <p key={w.code + w.message}>{w.message}</p>
          ))}
        </div>
      )}

      <div className="grid">
        {/* the screen's question: how many are coming? */}
        <section className="panel s8 row-top" aria-labelledby="seats-h">
          <div className="panel-head">
            <h2 id="seats-h" className="panel-title">
              Seats
            </h2>
            <span className="panel-meta">{closed ? "Final allocation" : "If the window closed now"}</span>
          </div>
          <div className="answer-figure">
            <span className="big">{seatsTaken}</span>
            <span className="of num">of {run.venueCapacity} seats, plus-ones included</span>
          </div>
          <SeatGrid capacity={run.venueCapacity} parties={plan.seatedParties} />
          <div className="seat-key" aria-hidden="true">
            <span>
              <i style={{ background: "var(--brass-ink)" }} />
              VIP
            </span>
            <span>
              <i style={{ background: "var(--brass)" }} />
              Guest
            </span>
            <span>
              <i style={{ background: "var(--brass-soft)", boxShadow: "inset 0 0 0 1.5px #d9c497" }} />
              Plus-one
            </span>
            <span>
              <i style={{ background: "#fff", boxShadow: "inset 0 0 0 1.5px var(--control)" }} />
              Free seat
            </span>
          </div>
          <div className="facts">
            <div className="fact">
              <p className="fact-label">Said yes</p>
              <p className="fact-value">{view.counts.attending}</p>
              <p className="fact-sub">{closed ? `${waitlistedFinal.length} waitlisted` : "before seating"}</p>
            </div>
            <div className="fact">
              <p className="fact-label">{closed ? "Never replied" : "Awaiting reply"}</p>
              <p className="fact-value">{pending.length}</p>
              <p className="fact-sub">{pendingVip.length ? `${plural(pendingVip.length, "VIP")} among them` : "no VIPs"}</p>
            </div>
            <div className="fact">
              <p className="fact-label">Unclear</p>
              <p className="fact-value">{view.counts.unclear}</p>
              <p className="fact-sub">one clarification each</p>
            </div>
            <div className="fact">
              <p className="fact-label">Declined</p>
              <p className="fact-value">{declined.length}</p>
              <p className="fact-sub">never emailed again</p>
            </div>
          </div>
          <p className="diet">
            {plan.allocation.dietary.length ? (
              <>
                Dietary needs of seated guests:{" "}
                {plan.allocation.dietary.map((d, i) => (
                  <span key={d.label} style={{ whiteSpace: "nowrap" }}>
                    {i > 0 ? " · " : ""}
                    <b>{d.label}</b> {d.count}
                  </span>
                ))}
              </>
            ) : (
              "No dietary needs among seated guests yet."
            )}
          </p>
        </section>

        {/* when does it close, and what happens next? */}
        <section className="panel s4 row-top" aria-labelledby="window-h">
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
                  <span className="step-name">{s.name}</span>
                  <span className="step-sub">{s.sub}</span>
                </span>
                <span className="step-time">{timeOnly(s.at)}</span>
              </li>
            ))}
          </ol>
        </section>

        {/* who might the host need to act on? */}
        <section className="panel s12" aria-labelledby="att-h">
          <div className="panel-head">
            <h2 id="att-h" className="panel-title">
              Needs you
            </h2>
            <span className="panel-meta num">{items.length ? plural(items.length, "guest") : ""}</span>
          </div>
          {items.length === 0 ? (
            <p className="calm">Nothing needs you. {closed ? "Every guest is accounted for in the report." : "The desk is handling every guest."}</p>
          ) : (
            <ul className="attention">
              {items.map((it) => (
                <li key={it.key} className="att-row">
                  <span className="att-who">{it.who}</span>
                  <span className="att-why">{it.why}</span>
                  <span className={`pill ${it.tone}`}>{it.tag}</span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="panel s12" aria-labelledby="guests-h">
          <div className="panel-head">
            <h2 id="guests-h" className="panel-title">
              Guests
            </h2>
            <span className="panel-meta num">
              {view.counts.guests} invited · {view.counts.vip} VIP · reminders every {run.reminderGapMinutes} min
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
                {view.guests.map((g) => {
                  const st = closed && g.finalStatus ? finalState(g) : replyState(g);
                  const seats = closed ? (g.finalCount ?? 0) : g.rsvpState === "attending" ? 1 + g.plusOnes : 0;
                  return (
                    <tr key={g.guestId}>
                      <td>
                        <span className="cell-main">{g.name || "No name"}</span>
                        <span className="cell-id">{g.guestId}</span>
                        {(g.vip || g.optedOut) && (
                          <span className="flags">
                            {g.vip && <span className="tag">VIP</span>}
                            {g.optedOut && <span className="pill">Asked not to be emailed</span>}
                          </span>
                        )}
                        <span className="cell-sub">{g.email}</span>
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

        <section className="panel s6" aria-labelledby="activity-h">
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
                <button type="button" className="link" style={{ marginTop: 14 }} onClick={() => setShowAll((v) => !v)}>
                  {showAll ? "Show fewer" : `Show all ${view.activity.length}`}
                </button>
              )}
            </>
          )}
        </section>

        <section className="panel s6" aria-labelledby="report-h">
          <div className="panel-head">
            <h2 id="report-h" className="panel-title">
              {closed ? "Final headcount email" : "Report preview"}
            </h2>
            {closed && view.finalReport && <CopyButton text={view.finalReport} />}
          </div>
          <div className="email">
            <p className="email-meta">{closed && run.finalSentAt ? `To the host (${run.hostEmail}) · ${timeOnly(run.finalSentAt)}` : `To the host (${run.hostEmail}) · at close`}</p>
            <p className="email-subj">[{run.eventId}] Final headcount</p>
            <pre className="report" aria-label={closed ? "Final headcount email body" : "Preview of the final headcount"}>
              {reportText}
            </pre>
          </div>
          <p className="report-note">
            {closed ? "This is exactly what the host received. It never goes to the caterer." : "Sent once, when the window closes. It changes as replies come in."}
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
  const taken = cells.filter((c) => c.cls !== "seat").length;
  return (
    <div className={`seats${capacity > 160 ? " dense" : capacity <= 40 ? " roomy" : ""}`} role="img" aria-label={`${taken} of ${capacity} seats taken`}>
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
        <span className="feed-what">
          {a.error ? `${label.replace(" sent", "")} failed` : label}
          {a.guestId ? ` · ${a.guestId}` : ""}
          <span className="feed-dir">{a.direction === "in" ? "received" : "sent"}</span>
        </span>
        {a.error ? (
          <span className="feed-text feed-error">{a.error.slice(0, 160)}</span>
        ) : a.direction === "in" && a.body ? (
          <span className="feed-text">
            <q>{a.body.length > 160 ? `${a.body.slice(0, 160)}…` : a.body}</q>
            {read ? ` ${read}` : ""}
          </span>
        ) : a.subject ? (
          <span className="feed-text">{a.subject}</span>
        ) : null}
      </span>
    </li>
  );
}

function CopyButton({ text }: { text: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      className="btn"
      style={{ height: 34 }}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setDone(true);
          setTimeout(() => setDone(false), 1600);
        } catch {}
      }}
    >
      {done ? "Copied" : "Copy report"}
    </button>
  );
}
