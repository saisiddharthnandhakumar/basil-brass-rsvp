import type { RosterIssue } from "./roster";

/** Every subject starts with the event ID, e.g. "[EV-01] …", so the thread is easy to find. */
export function tag(eventId: string | null | undefined): string {
  const id = (eventId ?? "").trim();
  return `[${id || "NO-EVENT-ID"}]`;
}

/** One subject for every guest email in a run, so Gmail keeps invite → reminders → clarification → waitlist in one thread. */
export function guestSubject(eventId: string, eventName: string): string {
  return `${tag(eventId)} RSVP: ${eventName}`;
}

export const hostSubjects = {
  final: (eventId: string) => `${tag(eventId)} Final headcount`,
  escalation: (eventId: string, guestId: string) => `${tag(eventId)} ESCALATION [${guestId}]`,
  rejected: (eventId: string | undefined) => `${tag(eventId)} Upload rejected: the guest list needs fixing`,
};

const SIGN_OFF = "Warm regards,\nBasil & Brass Events";

export function formatIST(d: Date): string {
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).format(d) + " IST";
}

function greet(name: string) {
  const first = name.trim().split(/\s+/)[0];
  return first ? `Hi ${first},` : "Hi there,";
}

type EventInfo = { eventId: string; eventName: string; closesAt: Date };

export function inviteEmail(e: EventInfo, guestName: string) {
  return `${greet(guestName)}

You're invited to ${e.eventName}. Could you reply to this email and let us know:

1. Are you coming?
2. Are you bringing anyone? If so, how many people?
3. Any dietary requirements, for you or anyone you bring?

Reply in your own words, for example: "Yes, coming with my wife, she's vegetarian."
Please reply by ${formatIST(e.closesAt)}.

If you'd rather not get any more emails about this event, just reply "stop".

${SIGN_OFF}`;
}

export function reminderEmail(e: EventInfo, guestName: string, n: number) {
  return `${greet(guestName)}

${n === 1 ? "A quick reminder" : "One last reminder"}: we haven't heard back from you about ${e.eventName}.

Just reply to this email and tell us:
1. Are you coming?
2. Are you bringing anyone, and how many?
3. Any dietary requirements?

RSVPs close at ${formatIST(e.closesAt)}. If we don't hear from you by then, we won't be able to hold a seat.
${n === 1 ? "" : "\nThis is the last reminder we'll send.\n"}
Reply "stop" if you'd rather not hear from us about this event.

${SIGN_OFF}`;
}

export function clarificationEmail(e: EventInfo, guestName: string, reason: "attendance" | "plus_ones") {
  const question =
    reason === "plus_ones"
      ? `Thanks for letting us know you're coming. Could you tell us exactly how many people you're bringing with you (for example "just me" or "me plus 2")?`
      : `Thanks for your reply. We weren't quite sure whether you'll be able to make it. Could you reply with a clear yes or no, and tell us how many people you're bringing, if anyone?`;
  return `${greet(guestName)}

${question}

We only need a one-line answer. If we still can't tell by ${formatIST(e.closesAt)}, we'll have to count you as not attending so the caterer gets an accurate number.

${SIGN_OFF}`;
}

export function waitlistEmail(e: EventInfo, guestName: string) {
  return `${greet(guestName)}

Thank you for replying to ${e.eventName}. Unfortunately the venue is now full, so you are on the WAITLIST.

You do not have a confirmed seat. If a seat opens up, the host will contact you directly.

${SIGN_OFF}`;
}

export function escalationEmail(
  e: { eventId: string; eventName: string },
  vip: { guestId: string; name: string; email: string; remindersSent: number },
) {
  return `VIP guest has not replied: ${vip.guestId}${vip.name ? ` (${vip.name}, ${vip.email})` : ` (${vip.email})`}

The RSVP window for ${e.eventName} has closed and this VIP did not reply to the invite or ${vip.remindersSent} reminder(s).

They are NOT counted in the final headcount. It is your call whether to follow up with them personally and add their seat.

Basil & Brass RSVP system`;
}

export function finalEmail(report: string) {
  return `${report}

Statuses: ATTENDING = confirmed seat (number includes plus-ones). WAITLISTED = wanted to come but the venue was full. DECLINED = said no, or stayed unclear after one clarification. NO_REPLY = never answered.

This report went only to you. The system never contacts the caterer.

Basil & Brass RSVP system`;
}

export function rejectedEmail(errors: RosterIssue[], fileName?: string) {
  const list = errors.map((e, i) => `${i + 1}. ${e.message}`).join("\n");
  return `The guest list${fileName ? ` “${fileName}”` : ""} could not be processed, so NO emails were sent to any guest.

What needs fixing:
${list}

Please correct the file and upload it again.

Basil & Brass RSVP system`;
}
