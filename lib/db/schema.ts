import { boolean, doublePrecision, integer, jsonb, pgTable, text, timestamp, uuid, index, uniqueIndex } from "drizzle-orm/pg-core";
import type { DietaryItem } from "../allocate";
import type { RosterIssue } from "../roster";

export const runs = pgTable(
  "runs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    eventId: text("event_id").notNull(),
    eventName: text("event_name").notNull(),
    venueCapacity: integer("venue_capacity").notNull(),
    hostEmail: text("host_email").notNull(),
    reminderGapMinutes: doublePrecision("reminder_gap_minutes").notNull(),
    rsvpWindowMinutes: doublePrecision("rsvp_window_minutes").notNull(),
    /** active → closing → closed */
    status: text("status").notNull().default("active"),
    startedAt: timestamp("started_at", { withTimezone: true }).notNull(),
    closesAt: timestamp("closes_at", { withTimezone: true }).notNull(),
    warnings: jsonb("warnings").$type<RosterIssue[]>().notNull().default([]),
    finalReport: text("final_report"),
    totalHeadcount: integer("total_headcount"),
    finalSentAt: timestamp("final_sent_at", { withTimezone: true }),
    closedAt: timestamp("closed_at", { withTimezone: true }),
    lockUntil: timestamp("lock_until", { withTimezone: true }),
    lastPolledAt: timestamp("last_polled_at", { withTimezone: true }),
    workflowRunId: text("workflow_run_id"),
    lastError: text("last_error"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("runs_status_idx").on(t.status)],
);

export const guests = pgTable(
  "guests",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    runId: uuid("run_id")
      .notNull()
      .references(() => runs.id, { onDelete: "cascade" }),
    guestId: text("guest_id").notNull(),
    name: text("name").notNull().default(""),
    email: text("email").notNull(),
    vip: boolean("vip").notNull().default(false),
    rowOrder: integer("row_order").notNull(),
    threadId: text("thread_id"),
    inviteMessageId: text("invite_message_id"), // RFC 822 Message-ID, for In-Reply-To threading
    inviteAttempts: integer("invite_attempts").notNull().default(0),
    inviteError: text("invite_error"),
    /** pending | attending | declined | unclear | clarify_unclear */
    rsvpState: text("rsvp_state").notNull().default("pending"),
    plusOnes: integer("plus_ones").notNull().default(0),
    dietary: jsonb("dietary").$type<DietaryItem[]>().notNull().default([]),
    optedOut: boolean("opted_out").notNull().default(false),
    bounced: boolean("bounced").notNull().default(false),
    remindersSent: integer("reminders_sent").notNull().default(0),
    clarificationSent: boolean("clarification_sent").notNull().default(false),
    decidedAt: timestamp("decided_at", { withTimezone: true }),
    lastReplyAt: timestamp("last_reply_at", { withTimezone: true }),
    finalStatus: text("final_status"),
    finalCount: integer("final_count"),
    waitlistNotifiedAt: timestamp("waitlist_notified_at", { withTimezone: true }),
    escalatedAt: timestamp("escalated_at", { withTimezone: true }),
  },
  (t) => [index("guests_run_idx").on(t.runId), index("guests_thread_idx").on(t.threadId), index("guests_email_idx").on(t.email)],
);

export const messages = pgTable(
  "messages",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    runId: uuid("run_id").references(() => runs.id, { onDelete: "cascade" }),
    guestRowId: uuid("guest_row_id").references(() => guests.id, { onDelete: "cascade" }),
    /** out | in */
    direction: text("direction").notNull(),
    /** invite | reminder | clarify | waitlist | escalation | final | rejected | reply | ignored | late | bounce | auto_reply */
    kind: text("kind").notNull(),
    gmailMessageId: text("gmail_message_id"),
    threadId: text("thread_id"),
    fromAddr: text("from_addr"),
    toAddr: text("to_addr"),
    subject: text("subject"),
    body: text("body"),
    parsed: jsonb("parsed"),
    error: text("error"),
    at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("messages_gmail_id_uq").on(t.gmailMessageId), index("messages_run_idx").on(t.runId, t.at)],
);

export type Run = typeof runs.$inferSelect;
export type Guest = typeof guests.$inferSelect;
export type Message = typeof messages.$inferSelect;
