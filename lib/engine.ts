import { and, asc, eq, inArray, isNull, lt, or, sql } from "drizzle-orm";
import { db, schema } from "./db";
import type { Guest, Run } from "./db/schema";
import { allocateSeats, type GuestSnapshot, type RsvpState } from "./allocate";
import { formatFinalReport } from "./report";
import { classifyReply, decide } from "./classify";
import { cleanReplyText, htmlToText } from "./text";
import {
  clarificationEmail,
  escalationEmail,
  finalEmail,
  guestSubject,
  hostSubjects,
  inviteEmail,
  reminderEmail,
  waitlistEmail,
} from "./emails";
import { getMessage, getMessageIdHeader, getMessageMeta, GmailError, listMessageIds, sendMail, senderAddress, type InboxMessage } from "./gmail";

const { runs, guests, messages } = schema;

const POLL_MS = Number(process.env.POLL_SECONDS || 30) * 1000;
const LOCK_MS = 4 * 60 * 1000;
const MAX_REMINDERS = 2;
const MAX_INVITE_ATTEMPTS = 3;

export type AdvanceResult = { done: boolean; nextWakeAt: number; status: string; locked?: boolean };

/* ------------------------------------------------------------------ */
/* Locking: one advance per run at a time (workflow + manual ticks).   */
/* ------------------------------------------------------------------ */

async function acquireLock(runId: string): Promise<boolean> {
  const until = new Date(Date.now() + LOCK_MS);
  const rows = await db()
    .update(runs)
    .set({ lockUntil: until })
    .where(and(eq(runs.id, runId), or(isNull(runs.lockUntil), lt(runs.lockUntil, new Date()))))
    .returning({ id: runs.id });
  return rows.length > 0;
}

async function releaseLock(runId: string) {
  await db().update(runs).set({ lockUntil: null }).where(eq(runs.id, runId));
}

/* ------------------------------------------------------------------ */
/* Outbound mail. Only guests of this run and the host can ever be     */
/* emailed; there is deliberately no caterer address anywhere.         */
/* ------------------------------------------------------------------ */

function canEmailGuest(run: Run, g: Guest, kind: string): boolean {
  if (g.optedOut || g.bounced) return false;
  if (g.rsvpState === "declined") return false;
  if (kind === "waitlist") return true; // sent at close
  return run.status === "active" && Date.now() < run.closesAt.getTime();
}

async function logOut(
  run: Run,
  kind: string,
  to: string,
  subject: string,
  body: string,
  result: { id?: string; threadId?: string; error?: string },
  guestRowId?: string,
) {
  await db()
    .insert(messages)
    .values({
      runId: run.id,
      guestRowId: guestRowId ?? null,
      direction: "out",
      kind,
      gmailMessageId: result.id ?? null,
      threadId: result.threadId ?? null,
      fromAddr: senderAddress() || null,
      toAddr: to,
      subject,
      body,
      error: result.error ?? null,
    })
    .onConflictDoNothing();
}

async function sendToGuest(run: Run, g: Guest, kind: "invite" | "reminder" | "clarify" | "waitlist", body: string) {
  if (!canEmailGuest(run, g, kind)) return { skipped: true as const };
  const subject = guestSubject(run.eventId, run.eventName);
  try {
    const sent = await sendMail({ to: g.email, subject, text: body, threadId: g.threadId, inReplyTo: g.inviteMessageId });
    await logOut(run, kind, g.email, subject, body, sent, g.id);
    return { sent };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    await logOut(run, kind, g.email, subject, body, { error: msg }, g.id);
    return { error: msg, retryable: err instanceof GmailError ? err.retryable : true };
  }
}

async function sendToHost(run: Run, kind: "final" | "escalation", subject: string, body: string) {
  try {
    const sent = await sendMail({ to: run.hostEmail, subject, text: body });
    await logOut(run, kind, run.hostEmail, subject, body, sent);
    return { ok: true as const };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    await logOut(run, kind, run.hostEmail, subject, body, { error: msg });
    return { ok: false as const, error: msg };
  }
}

const eventInfo = (run: Run) => ({ eventId: run.eventId, eventName: run.eventName, closesAt: run.closesAt });

/* ------------------------------------------------------------------ */
/* Invites                                                             */
/* ------------------------------------------------------------------ */

async function sendPendingInvites(run: Run) {
  if (run.status !== "active" || Date.now() >= run.closesAt.getTime()) return;
  const pending = await db()
    .select()
    .from(guests)
    .where(and(eq(guests.runId, run.id), isNull(guests.threadId), lt(guests.inviteAttempts, MAX_INVITE_ATTEMPTS)))
    .orderBy(asc(guests.rowOrder));

  for (const g of pending) {
    // claim this attempt so a concurrent advance can't double-send
    const claimed = await db()
      .update(guests)
      .set({ inviteAttempts: g.inviteAttempts + 1 })
      .where(and(eq(guests.id, g.id), eq(guests.inviteAttempts, g.inviteAttempts), isNull(guests.threadId)))
      .returning({ id: guests.id });
    if (!claimed.length) continue;

    const res = await sendToGuest(run, g, "invite", inviteEmail(eventInfo(run), g.name));
    if ("sent" in res && res.sent) {
      const messageIdHeader = await getMessageIdHeader(res.sent.id).catch(() => null);
      await db()
        .update(guests)
        .set({ threadId: res.sent.threadId, inviteMessageId: messageIdHeader, inviteError: null })
        .where(eq(guests.id, g.id));
    } else if ("error" in res) {
      await db().update(guests).set({ inviteError: res.error }).where(eq(guests.id, g.id));
    }
    await new Promise((r) => setTimeout(r, 120)); // stay well under Gmail's per-second send limits
  }
}

/* ------------------------------------------------------------------ */
/* Reminders: at T0+gap and T0+2·gap, only if before the window closes */
/* ------------------------------------------------------------------ */

export function reminderDueAt(run: Pick<Run, "startedAt" | "reminderGapMinutes">, n: number): number {
  return run.startedAt.getTime() + n * run.reminderGapMinutes * 60_000;
}

async function sendDueReminders(run: Run) {
  if (run.status !== "active") return;
  const now = Date.now();
  // The latest reminder slot that is due and still before the close (0 if none yet).
  let dueSlot = 0;
  for (let n = 1; n <= MAX_REMINDERS; n++) {
    const due = reminderDueAt(run, n);
    if (due <= now && due < run.closesAt.getTime()) dueSlot = n;
  }
  if (!dueSlot) return;

  const targets = await db()
    .select()
    .from(guests)
    .where(
      and(
        eq(guests.runId, run.id),
        eq(guests.rsvpState, "pending"),
        lt(guests.remindersSent, dueSlot),
        eq(guests.optedOut, false),
        eq(guests.bounced, false),
        sql`${guests.threadId} is not null`,
        // Anyone who has replied at all is not chased, even if that reply is still being read.
        sql`not exists (select 1 from ${messages} m where m.guest_row_id = ${guests.id} and m.direction = 'in' and m.kind = 'reply')`,
      ),
    )
    .orderBy(asc(guests.rowOrder));

  for (const g of targets) {
    // One reminder per guest per tick. If the engine fell behind and two slots are due, the
    // earlier one is skipped rather than sending two emails back to back.
    const claimed = await db()
      .update(guests)
      .set({ remindersSent: dueSlot })
      .where(and(eq(guests.id, g.id), eq(guests.remindersSent, g.remindersSent), eq(guests.rsvpState, "pending")))
      .returning({ id: guests.id });
    if (!claimed.length) continue;
    await sendToGuest(run, g, "reminder", reminderEmail(eventInfo(run), g.name, dueSlot));
    await new Promise((r) => setTimeout(r, 120));
  }
}

/* ------------------------------------------------------------------ */
/* Inbox: poll once for every active run (they share one mailbox)      */
/* ------------------------------------------------------------------ */

const AUTO_SUBJECT_RE = /^(automatic reply|auto(matic)?[- ]?reply|out of (the )?office|autoreply|away from|on leave|delivery status notification|undeliverable|undelivered mail|mail delivery failed)/i;

function isAutoReply(m: InboxMessage): boolean {
  const h = m.headers;
  const autoSubmitted = (h["auto-submitted"] ?? "").toLowerCase();
  if (autoSubmitted && autoSubmitted !== "no") return true;
  if (h["x-autoreply"] || h["x-autorespond"] || h["x-auto-response-suppress"]?.toLowerCase().includes("all")) return true;
  if (/^(auto_reply|bulk|junk|list)$/i.test((h["precedence"] ?? "").trim())) return true;
  const subj = m.subject.replace(/^(re|fw|fwd):\s*/i, "").replace(/^\[[^\]]*\]\s*/, "");
  return AUTO_SUBJECT_RE.test(subj);
}

function isBounce(m: InboxMessage): boolean {
  return /^(mailer-daemon|postmaster)@/i.test(m.from) || /delivery status notification|undeliver|mail delivery (failed|subsystem)/i.test(m.subject);
}

export async function pollInbox(): Promise<{ fetched: number; processed: number }> {
  const active = await db().select().from(runs).where(inArray(runs.status, ["active", "closing"]));
  if (!active.length) return { fetched: 0, processed: 0 };
  const earliest = Math.min(...active.map((r) => r.startedAt.getTime()));
  const afterSec = Math.floor(earliest / 1000) - 120;

  const ids = await listMessageIds(`in:inbox after:${afterSec}`);
  if (!ids.length) return { fetched: 0, processed: 0 };

  const known = await db()
    .select({ id: messages.gmailMessageId })
    .from(messages)
    .where(inArray(messages.gmailMessageId, ids.map((i) => i.id)));
  const knownSet = new Set(known.map((k) => k.id));
  const fresh = ids.filter((i) => !knownSet.has(i.id));
  if (!fresh.length) return { fetched: ids.length, processed: 0 };

  // Privacy: the mailbox may be a personal one. Open a message's body only when it belongs to a guest
  // thread, comes from a guest address, or is a bounce. Everything else is skipped by id alone.
  const liveGuests = await db()
    .select({ threadId: guests.threadId, email: guests.email })
    .from(guests)
    .innerJoin(runs, eq(guests.runId, runs.id))
    .where(inArray(runs.status, ["active", "closing"]));
  const guestThreads = new Set(liveGuests.map((g) => g.threadId).filter(Boolean) as string[]);
  const guestEmails = new Set(liveGuests.map((g) => g.email));

  const full: InboxMessage[] = [];
  for (const { id, threadId } of fresh) {
    try {
      if (!guestThreads.has(threadId)) {
        const meta = await getMessageMeta(id);
        const relevant = guestEmails.has(meta.from) || isBounce({ ...meta, text: "", html: "" });
        if (!relevant) {
          await db()
            .insert(messages)
            .values({ direction: "in", kind: "ignored", gmailMessageId: id, at: new Date(meta.internalDate) })
            .onConflictDoNothing();
          continue;
        }
      }
      full.push(await getMessage(id));
    } catch (err) {
      console.warn("[inbox] could not fetch", id, err);
    }
  }
  full.sort((a, b) => a.internalDate - b.internalDate);

  let processed = 0;
  for (const m of full) {
    try {
      if (await handleInbound(m)) processed++;
    } catch (err) {
      console.error("[inbox] failed to handle", m.id, err);
    }
  }
  return { fetched: ids.length, processed };
}

/** Find which guest (in which run) an inbound message belongs to. Thread first, then sender address. */
async function matchGuest(m: InboxMessage): Promise<{ run: Run; guest: Guest } | null> {
  const byThread = await db()
    .select({ g: guests, r: runs })
    .from(guests)
    .innerJoin(runs, eq(guests.runId, runs.id))
    .where(eq(guests.threadId, m.threadId))
    .limit(1);
  if (byThread.length) return { run: byThread[0].r, guest: byThread[0].g };

  const candidates = await db()
    .select({ g: guests, r: runs })
    .from(guests)
    .innerJoin(runs, eq(guests.runId, runs.id))
    .where(and(eq(guests.email, m.from), inArray(runs.status, ["active", "closing"])));
  if (!candidates.length) return null;
  if (candidates.length === 1) return { run: candidates[0].r, guest: candidates[0].g };
  // Same person invited to several live events: prefer the one whose [EVENT-ID] is in the subject, else the newest.
  const tagged = candidates.find((c) => m.subject.includes(`[${c.r.eventId}]`));
  const pick = tagged ?? candidates.sort((a, b) => b.r.startedAt.getTime() - a.r.startedAt.getTime())[0];
  return { run: pick.r, guest: pick.g };
}

async function findBouncedGuest(m: InboxMessage): Promise<{ run: Run; guest: Guest } | null> {
  const byThread = await matchGuest({ ...m, from: "" });
  if (byThread) return byThread;
  const body = `${m.text}\n${m.html}`.toLowerCase();
  const live = await db()
    .select({ g: guests, r: runs })
    .from(guests)
    .innerJoin(runs, eq(guests.runId, runs.id))
    .where(inArray(runs.status, ["active", "closing"]));
  const hit = live.find((x) => body.includes(x.g.email));
  return hit ? { run: hit.r, guest: hit.g } : null;
}

/** Returns true if this call claimed and processed the message. */
async function handleInbound(m: InboxMessage): Promise<boolean> {
  const sender = senderAddress();
  const textRaw = m.text || htmlToText(m.html);

  const record = async (kind: string, match: { run: Run; guest: Guest } | null, extra: { parsed?: unknown; body?: string } = {}) => {
    const rows = await db()
      .insert(messages)
      .values({
        runId: match?.run.id ?? null,
        guestRowId: match?.guest.id ?? null,
        direction: "in",
        kind,
        gmailMessageId: m.id,
        threadId: m.threadId,
        // Unmatched mail keeps no sender, subject or body.
        fromAddr: match ? m.from : null,
        toAddr: sender || null,
        subject: match ? m.subject : null,
        body: match ? (extra.body ?? cleanReplyText(textRaw).slice(0, 4000)) : null,
        parsed: extra.parsed ?? null,
        at: new Date(m.internalDate),
      })
      .onConflictDoNothing()
      .returning({ id: messages.id });
    return rows[0]?.id ?? null;
  };

  // Our own outgoing emails can land in the inbox when a guest or the host shares this mailbox.
  // They never start with "Re:", while a guest's reply does, so a reply typed from this same account still counts.
  if (sender && m.from === sender && !/^\s*re\s*:/i.test(m.subject)) {
    await record("ignored", null, { body: "" });
    return false;
  }

  if (isBounce(m)) {
    const match = await findBouncedGuest(m);
    const claimed = await record("bounce", match);
    if (claimed && match) await db().update(guests).set({ bounced: true }).where(eq(guests.id, match.guest.id));
    return Boolean(claimed);
  }

  const match = await matchGuest(m);
  if (!match) {
    await record("ignored", null, { body: "" });
    return false;
  }
  if (isAutoReply(m)) {
    await record("auto_reply", match);
    return false;
  }
  if (m.internalDate >= match.run.closesAt.getTime() || match.run.status === "closed") {
    await record("late", match);
    return false;
  }

  // Claim the message before doing any work, so concurrent pollers never process it twice.
  const msgRowId = await record("reply", match);
  if (!msgRowId) return false;
  try {
    return await processReply(m, match, msgRowId, textRaw);
  } catch (err) {
    await db().delete(messages).where(eq(messages.id, msgRowId)); // unclaim: retried next tick
    throw err;
  }
}

async function processReply(m: InboxMessage, match: { run: Run; guest: Guest }, msgRowId: string, textRaw: string): Promise<boolean> {

  const { run } = match;
  // Re-read the guest after claiming (state may have changed).
  const [guest] = await db().select().from(guests).where(eq(guests.id, match.guest.id));
  const cleaned = cleanReplyText(textRaw);

  const earlier = await db()
    .select({ body: messages.body })
    .from(messages)
    .where(and(eq(messages.guestRowId, guest.id), eq(messages.direction, "in"), eq(messages.kind, "reply"), sql`${messages.id} <> ${msgRowId}`))
    .orderBy(asc(messages.at));

  const parsed = await classifyReply(cleaned, {
    guestName: guest.name,
    eventName: run.eventName,
    previousReplies: earlier.map((e) => e.body ?? "").filter(Boolean),
    wasAskedToClarify: guest.clarificationSent,
  });
  const decision = decide(parsed);
  await db().update(messages).set({ parsed: { ...parsed, decision } }).where(eq(messages.id, msgRowId));

  const replyAt = new Date(m.internalDate);
  const optedOut = guest.optedOut || decision.optOut;

  if (decision.kind === "attending") {
    await db()
      .update(guests)
      .set({
        rsvpState: "attending",
        plusOnes: decision.plusOnes,
        dietary: decision.dietary,
        optedOut,
        lastReplyAt: replyAt,
        // Keep the original reply time if they were already attending (e.g. updating plus-ones); reply order is first-come.
        decidedAt: guest.rsvpState === "attending" && guest.decidedAt ? guest.decidedAt : replyAt,
      })
      .where(eq(guests.id, guest.id));
    return true;
  }

  if (decision.kind === "declined") {
    await db()
      .update(guests)
      .set({ rsvpState: "declined", plusOnes: 0, dietary: [], optedOut, decidedAt: null, lastReplyAt: replyAt })
      .where(eq(guests.id, guest.id));
    return true;
  }

  // Unclear. A guest who already gave a clear answer keeps it (e.g. a later "thanks!" doesn't undo a yes).
  if (guest.rsvpState === "attending" || guest.rsvpState === "declined") {
    await db().update(guests).set({ lastReplyAt: replyAt }).where(eq(guests.id, guest.id));
    return true;
  }

  if (!guest.clarificationSent) {
    const claimed = await db()
      .update(guests)
      .set({ rsvpState: "unclear", clarificationSent: true, lastReplyAt: replyAt, optedOut })
      .where(and(eq(guests.id, guest.id), eq(guests.clarificationSent, false)))
      .returning();
    if (claimed.length) await sendToGuest(run, claimed[0], "clarify", clarificationEmail(eventInfo(run), guest.name, decision.reason));
    return true;
  }

  // Still unclear after the one clarification → counted as not attending.
  await db().update(guests).set({ rsvpState: "clarify_unclear", lastReplyAt: replyAt, optedOut }).where(eq(guests.id, guest.id));
  return true;
}

/* ------------------------------------------------------------------ */
/* Close-out                                                           */
/* ------------------------------------------------------------------ */

function snapshot(g: Guest): GuestSnapshot {
  return {
    guestId: g.guestId,
    name: g.name,
    vip: g.vip,
    rowOrder: g.rowOrder,
    rsvpState: g.rsvpState as RsvpState,
    plusOnes: g.plusOnes,
    dietary: g.dietary ?? [],
    decidedAt: g.decidedAt ? g.decidedAt.getTime() : null,
  };
}

async function finalize(runId: string) {
  await db().update(runs).set({ status: "closing" }).where(and(eq(runs.id, runId), eq(runs.status, "active")));
  let [run] = await db().select().from(runs).where(eq(runs.id, runId));
  let all = await db().select().from(guests).where(eq(guests.runId, runId)).orderBy(asc(guests.rowOrder));

  // 1. Allocate once and persist, so retries reuse the same answer.
  if (!run.finalReport) {
    const allocation = allocateSeats(all.map(snapshot), run.venueCapacity);
    const byId = new Map(allocation.outcomes.map((o) => [o.guestId, o]));
    for (const g of all) {
      const o = byId.get(g.guestId)!;
      await db().update(guests).set({ finalStatus: o.status, finalCount: o.count }).where(eq(guests.id, g.id));
    }
    const report = formatFinalReport(allocation);
    await db()
      .update(runs)
      .set({ finalReport: report, totalHeadcount: allocation.totalHeadcount })
      .where(and(eq(runs.id, runId), isNull(runs.finalReport)));
    [run] = await db().select().from(runs).where(eq(runs.id, runId));
    all = await db().select().from(guests).where(eq(guests.runId, runId)).orderBy(asc(guests.rowOrder));
  }

  // 2. VIPs who never replied → one ESCALATION email each, straight away.
  for (const g of all.filter((x) => x.vip && x.finalStatus === "NO_REPLY" && !x.escalatedAt)) {
    const claimed = await db()
      .update(guests)
      .set({ escalatedAt: new Date() })
      .where(and(eq(guests.id, g.id), isNull(guests.escalatedAt)))
      .returning({ id: guests.id });
    if (!claimed.length) continue;
    const res = await sendToHost(run, "escalation", hostSubjects.escalation(run.eventId, g.guestId), escalationEmail(run, g));
    if (!res.ok) await db().update(guests).set({ escalatedAt: null }).where(eq(guests.id, g.id)); // retry next tick
  }

  // 3. The one Final headcount email.
  if (!run.finalSentAt) {
    const claimed = await db()
      .update(runs)
      .set({ finalSentAt: new Date() })
      .where(and(eq(runs.id, runId), isNull(runs.finalSentAt)))
      .returning({ id: runs.id });
    if (claimed.length) {
      const res = await sendToHost(run, "final", hostSubjects.final(run.eventId), finalEmail(run.finalReport!));
      if (!res.ok) {
        await db().update(runs).set({ finalSentAt: null, lastError: res.error }).where(eq(runs.id, runId));
        return false;
      }
    }
  }

  // 4. Tell everyone who doesn't fit that they are on the waitlist.
  for (const g of all.filter((x) => x.finalStatus === "WAITLISTED" && !x.waitlistNotifiedAt)) {
    const claimed = await db()
      .update(guests)
      .set({ waitlistNotifiedAt: new Date() })
      .where(and(eq(guests.id, g.id), isNull(guests.waitlistNotifiedAt)))
      .returning();
    if (!claimed.length) continue;
    await sendToGuest(run, claimed[0], "waitlist", waitlistEmail(eventInfo(run), g.name));
  }

  await db().update(runs).set({ status: "closed", closedAt: new Date() }).where(eq(runs.id, runId));
  return true;
}

/* ------------------------------------------------------------------ */
/* One idempotent tick. Called by the durable workflow and by          */
/* the manual “check now” endpoint.                                    */
/* ------------------------------------------------------------------ */

export async function advanceRun(runId: string): Promise<AdvanceResult> {
  const [initial] = await db().select().from(runs).where(eq(runs.id, runId));
  if (!initial) return { done: true, nextWakeAt: Date.now(), status: "missing" };
  if (initial.status === "closed") return { done: true, nextWakeAt: Date.now(), status: "closed" };

  if (!(await acquireLock(runId))) {
    return { done: false, nextWakeAt: Date.now() + 15_000, status: initial.status, locked: true };
  }
  try {
    let [run] = await db().select().from(runs).where(eq(runs.id, runId));

    await sendPendingInvites(run);

    try {
      await pollInbox();
      await db().update(runs).set({ lastPolledAt: new Date(), lastError: null }).where(eq(runs.id, runId));
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error("[advance] inbox poll failed", msg);
      await db().update(runs).set({ lastError: `Inbox check failed: ${msg}` }).where(eq(runs.id, runId));
    }

    [run] = await db().select().from(runs).where(eq(runs.id, runId));
    const now = Date.now();

    if (now >= run.closesAt.getTime() || run.status === "closing") {
      const ok = await finalize(runId);
      return ok
        ? { done: true, nextWakeAt: now, status: "closed" }
        : { done: false, nextWakeAt: now + 30_000, status: "closing" };
    }

    await sendDueReminders(run);

    const nextReminders = [1, 2].map((n) => reminderDueAt(run, n)).filter((t) => t > now && t < run.closesAt.getTime());
    const next = Math.min(now + POLL_MS, run.closesAt.getTime() + 1000, ...nextReminders.map((t) => t + 500));
    return { done: false, nextWakeAt: Math.max(next, now + 5_000), status: run.status };
  } finally {
    await releaseLock(runId);
  }
}
