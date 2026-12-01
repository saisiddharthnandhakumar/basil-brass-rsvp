import { asc, desc, eq } from "drizzle-orm";
import { db, schema } from "./db";
import type { Roster, RosterIssue } from "./roster";

const { runs, guests, messages } = schema;

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function createRun(roster: Roster, warnings: RosterIssue[]) {
  const startedAt = new Date();
  const closesAt = new Date(startedAt.getTime() + roster.event.rsvpWindowMinutes * 60_000);
  const [run] = await db()
    .insert(runs)
    .values({
      eventId: roster.event.eventId,
      eventName: roster.event.eventName,
      venueCapacity: roster.event.venueCapacity,
      hostEmail: roster.event.hostEmail,
      reminderGapMinutes: roster.event.reminderGapMinutes,
      rsvpWindowMinutes: roster.event.rsvpWindowMinutes,
      startedAt,
      closesAt,
      warnings,
    })
    .returning();
  await db()
    .insert(guests)
    .values(
      roster.guests.map((g) => ({
        runId: run.id,
        guestId: g.guestId,
        name: g.name,
        email: g.email,
        vip: g.vip,
        rowOrder: g.rowOrder,
      })),
    );
  return run;
}

export function maskEmail(email: string): string {
  const [user, domain] = email.split("@");
  if (!domain) return "•••";
  const keep = user.length <= 2 ? user.slice(0, 1) : user.slice(0, 2);
  return `${keep}${"•".repeat(Math.max(2, Math.min(6, user.length - keep.length)))}@${domain}`;
}

export type RunView = Awaited<ReturnType<typeof getRunView>>;

export async function getRunView(runId: string) {
  if (!UUID_RE.test(runId)) return null;
  const [run] = await db().select().from(runs).where(eq(runs.id, runId));
  if (!run) return null;
  const gs = await db().select().from(guests).where(eq(guests.runId, runId)).orderBy(asc(guests.rowOrder));
  const ms = await db().select().from(messages).where(eq(messages.runId, runId)).orderBy(desc(messages.at)).limit(300);
  const guestIdByRow = new Map(gs.map((g) => [g.id, g.guestId]));

  const live = (s: string) => gs.filter((g) => g.rsvpState === s).length;
  const attendingSeats = gs.filter((g) => g.rsvpState === "attending").reduce((n, g) => n + 1 + g.plusOnes, 0);

  return {
    run: {
      id: run.id,
      eventId: run.eventId,
      eventName: run.eventName,
      venueCapacity: run.venueCapacity,
      hostEmail: maskEmail(run.hostEmail),
      reminderGapMinutes: run.reminderGapMinutes,
      rsvpWindowMinutes: run.rsvpWindowMinutes,
      status: run.status,
      startedAt: run.startedAt.toISOString(),
      closesAt: run.closesAt.toISOString(),
      closedAt: run.closedAt?.toISOString() ?? null,
      finalSentAt: run.finalSentAt?.toISOString() ?? null,
      lastPolledAt: run.lastPolledAt?.toISOString() ?? null,
      lastError: run.lastError,
      warnings: run.warnings,
      totalHeadcount: run.totalHeadcount,
    },
    finalReport: run.finalReport,
    counts: {
      guests: gs.length,
      invited: gs.filter((g) => g.threadId).length,
      pending: live("pending"),
      attending: live("attending"),
      attendingSeats,
      declined: live("declined"),
      unclear: live("unclear") + live("clarify_unclear"),
      vip: gs.filter((g) => g.vip).length,
    },
    guests: gs.map((g) => ({
      guestId: g.guestId,
      name: g.name,
      email: maskEmail(g.email),
      vip: g.vip,
      rsvpState: g.rsvpState,
      plusOnes: g.plusOnes,
      dietary: g.dietary,
      optedOut: g.optedOut,
      bounced: g.bounced,
      remindersSent: g.remindersSent,
      clarificationSent: g.clarificationSent,
      invited: Boolean(g.threadId),
      inviteError: g.inviteError,
      decidedAt: g.decidedAt?.toISOString() ?? null,
      finalStatus: g.finalStatus,
      finalCount: g.finalCount,
    })),
    activity: ms.map((m) => ({
      id: m.id,
      direction: m.direction,
      kind: m.kind,
      guestId: m.guestRowId ? (guestIdByRow.get(m.guestRowId) ?? null) : null,
      subject: m.subject,
      body: m.body,
      parsed: m.parsed,
      error: m.error,
      at: m.at.toISOString(),
    })),
  };
}

export async function listRecentRuns(limit = 8) {
  const rows = await db()
    .select({
      id: runs.id,
      eventId: runs.eventId,
      eventName: runs.eventName,
      status: runs.status,
      createdAt: runs.createdAt,
      closesAt: runs.closesAt,
      totalHeadcount: runs.totalHeadcount,
    })
    .from(runs)
    .orderBy(desc(runs.createdAt))
    .limit(limit);
  return rows.map((r) => ({ ...r, createdAt: r.createdAt.toISOString(), closesAt: r.closesAt.toISOString() }));
}
