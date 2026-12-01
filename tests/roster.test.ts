import { describe, expect, it } from "vitest";
import { parseRoster } from "@/lib/roster";
import { buildWorkbook, EVENT_HEADERS, GUEST_HEADERS, validEvent, validGuests } from "@/scripts/workbook";

async function parse(opts: Parameters<typeof buildWorkbook>[0], name = "roster.xlsx") {
  return parseRoster(await buildWorkbook(opts), name);
}
function codes(r: Awaited<ReturnType<typeof parseRoster>>) {
  return r.ok ? [] : r.errors.map((e) => e.code);
}

describe("parseRoster – valid input", () => {
  it("parses the template shape", async () => {
    const r = await parse({ guests: validGuests(3), event: validEvent() });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.roster.event).toEqual({
      eventId: "EV-01",
      eventName: "Annual Client Dinner",
      venueCapacity: 60,
      hostEmail: "host@example.com",
      reminderGapMinutes: 15,
      rsvpWindowMinutes: 45,
    });
    expect(r.roster.guests.map((g) => [g.guestId, g.vip])).toEqual([
      ["G001", true],
      ["G002", false],
      ["G003", false],
    ]);
  });

  it("tolerates header case/spacing, sheet-name case, text numbers, mailto:, blank rows, extra columns", async () => {
    const r = await parse({
      guestSheetName: " guests ",
      eventSheetName: "EVENT",
      guests: [
        ["Guest ID", "Name", "Email", "VIP", "Notes"],
        ["G001", "A", "  MAILTO:A@Example.com ", "y", "x"],
        [null, null, null, null, null],
        ["G002", "", "b@example.com", "", ""],
      ],
      event: [
        ["Event ID", "Event Name", "Venue Capacity", "Host Email", "Reminder Gap Minutes", "RSVP Window Minutes"],
        ["EV-9", "Dinner", "60", "Host@Example.com", "15", "45"],
      ],
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.roster.guests[0]).toMatchObject({ email: "a@example.com", vip: true });
    expect(r.roster.guests[1]).toMatchObject({ vip: false, name: "" });
    expect(r.roster.event.venueCapacity).toBe(60);
    expect(r.roster.event.hostEmail).toBe("host@example.com");
    expect(r.warnings.map((w) => w.code)).toContain("GUEST_NAME_MISSING");
  });

  it("warns (not rejects) on window > 120 and gap >= window", async () => {
    const r = await parse({ guests: validGuests(1), event: validEvent({ rsvp_window_minutes: 180, reminder_gap_minutes: 200 }) });
    expect(r.ok).toBe(true);
    expect(r.warnings.map((w) => w.code).sort()).toEqual(["NO_REMINDERS_FIT", "WINDOW_OVER_TWO_HOURS"]);
  });
});

describe("parseRoster – rejections", () => {
  it("empty file", async () => {
    expect(codes(await parseRoster(new Uint8Array(), "a.xlsx"))).toEqual(["FILE_EMPTY"]);
    expect(codes(await parseRoster(null))).toEqual(["FILE_EMPTY"]);
  });
  it("wrong extension", async () => {
    const r = await parse({ guests: validGuests(), event: validEvent() }, "guests.csv");
    expect(codes(r)).toEqual(["FILE_TYPE"]);
  });
  it("garbage bytes", async () => {
    expect(codes(await parseRoster(new TextEncoder().encode("not a spreadsheet"), "a.xlsx"))).toEqual(["FILE_UNREADABLE"]);
  });
  it("missing Guests sheet", async () => {
    expect(codes(await parse({ guests: null, event: validEvent() }))).toContain("MISSING_SHEET_GUESTS");
  });
  it("missing Event sheet", async () => {
    expect(codes(await parse({ guests: validGuests(), event: null }))).toContain("MISSING_SHEET_EVENT");
  });
  it("empty guest list (headers only)", async () => {
    expect(codes(await parse({ guests: [GUEST_HEADERS], event: validEvent() }))).toEqual(["GUESTS_EMPTY"]);
  });
  it("empty guest list (blank sheet)", async () => {
    expect(codes(await parse({ guests: [], event: validEvent() }))).toEqual(["GUESTS_EMPTY"]);
  });
  it("guest with no email", async () => {
    const r = await parse({ guests: [GUEST_HEADERS, ["G001", "A", "", "No"]], event: validEvent() });
    expect(codes(r)).toEqual(["GUEST_EMAIL_MISSING"]);
    expect(r.ok ? null : r.errors[0]).toMatchObject({ row: 2, guestId: "G001" });
  });
  it("invalid email", async () => {
    expect(codes(await parse({ guests: [GUEST_HEADERS, ["G001", "A", "not-an-email", "No"]], event: validEvent() }))).toEqual([
      "GUEST_EMAIL_INVALID",
    ]);
  });
  it("missing guest_id, duplicate id, duplicate email, bad vip", async () => {
    const r = await parse({
      guests: [
        GUEST_HEADERS,
        ["", "A", "a@example.com", "No"],
        ["G002", "B", "b@example.com", "No"],
        ["G002", "C", "c@example.com", "No"],
        ["G004", "D", "B@example.com", "No"],
        ["G005", "E", "e@example.com", "sometimes"],
      ],
      event: validEvent(),
    });
    expect(codes(r).sort()).toEqual(["GUEST_EMAIL_DUPLICATE", "GUEST_ID_DUPLICATE", "GUEST_ID_MISSING", "GUEST_VIP_INVALID"]);
  });
  it("missing columns", async () => {
    const r = await parse({ guests: [["guest_id", "name"], ["G1", "A"]], event: [["event_id"], ["EV"]] });
    expect(codes(r).sort()).toEqual(["EVENT_MISSING_COLUMNS", "GUESTS_MISSING_COLUMNS"]);
  });
  it("event with no data row", async () => {
    expect(codes(await parse({ guests: validGuests(), event: [EVENT_HEADERS] }))).toEqual(["EVENT_NO_ROW"]);
  });
  it("event with two rows", async () => {
    const ev = validEvent();
    expect(codes(await parse({ guests: validGuests(), event: [...ev, ev[1]] }))).toEqual(["EVENT_MULTIPLE_ROWS"]);
  });
  it("event with no host email", async () => {
    const r = await parse({ guests: validGuests(), event: validEvent({ host_email: null }) });
    expect(codes(r)).toEqual(["HOST_EMAIL_MISSING"]);
    expect(r.ok ? null : r.hostEmail).toBeUndefined();
    expect(r.ok ? null : r.eventId).toBe("EV-01");
  });
  it("invalid host email, missing event id, bad numbers", async () => {
    const r = await parse({
      guests: validGuests(),
      event: validEvent({ host_email: "host", event_id: null, venue_capacity: 12.5, reminder_gap_minutes: -1, rsvp_window_minutes: "soon" }),
    });
    expect(codes(r).sort()).toEqual([
      "CAPACITY_INVALID",
      "EVENT_ID_MISSING",
      "HOST_EMAIL_INVALID",
      "REMINDER_GAP_INVALID",
      "RSVP_WINDOW_INVALID",
    ]);
  });
  it("capacity zero", async () => {
    expect(codes(await parse({ guests: validGuests(), event: validEvent({ venue_capacity: 0 }) }))).toEqual(["CAPACITY_INVALID"]);
  });
  it("keeps host email when only guests are broken, so the host can be told", async () => {
    const r = await parse({ guests: [GUEST_HEADERS], event: validEvent() });
    expect(r.ok ? null : r.hostEmail).toBe("host@example.com");
  });
});
