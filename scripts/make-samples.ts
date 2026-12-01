/**
 * Writes sample rosters into samples/ for testing and the demo.
 *   npx tsx scripts/make-samples.ts [your-test-inbox@gmail.com]
 * Pass a Gmail address you control; guests become plus-addresses of it (you+g001@gmail.com …)
 * so you can reply as each guest. Without one, example.com addresses are used (invalid samples only need shape).
 */
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { buildWorkbook, EVENT_HEADERS, GUEST_HEADERS, validEvent, type Cell } from "./workbook";

const base = process.argv[2] ?? "guest@example.com";
const [user, domain] = base.split("@");
const addr = (tag: string) => `${user}+${tag}@${domain}`;
const host = process.argv[3] ?? addr("host");

const out = path.join(process.cwd(), "samples");
mkdirSync(out, { recursive: true });

const names = ["Neha Joshi", "Arjun Mehta", "Priya Kulkarni", "Rohan Deshpande", "Ananya Iyer", "Vikram Patil"];
const demoGuests: Cell[][] = [
  GUEST_HEADERS,
  ...names.map((n, i) => {
    const id = `G${String(i + 1).padStart(3, "0")}`;
    return [id, n, addr(id.toLowerCase()), i === 0 || i === 5 ? "Yes" : "No"] as Cell[];
  }),
];

const files: Record<string, Parameters<typeof buildWorkbook>[0]> = {
  // A short live demo: capacity 4, reminders every 2 min, window 8 min.
  "valid_demo_short_window.xlsx": {
    guests: demoGuests,
    event: validEvent({ event_id: "EV-DEMO", event_name: "Demo Client Dinner", venue_capacity: 4, host_email: host, reminder_gap_minutes: 2, rsvp_window_minutes: 8 }),
  },
  // The template's own values.
  "valid_template_values.xlsx": {
    guests: demoGuests,
    event: validEvent({ host_email: host }),
  },
  "invalid_missing_guests_sheet.xlsx": { guests: null, event: validEvent({ host_email: host }) },
  "invalid_missing_event_sheet.xlsx": { guests: demoGuests, event: null },
  "invalid_empty_guest_list.xlsx": { guests: [GUEST_HEADERS], event: validEvent({ host_email: host }) },
  "invalid_guest_without_email.xlsx": {
    guests: [GUEST_HEADERS, ["G001", "Neha Joshi", addr("g001"), "Yes"], ["G002", "Arjun Mehta", "", "No"]],
    event: validEvent({ host_email: host }),
  },
  "invalid_no_host_email.xlsx": { guests: demoGuests, event: validEvent({ host_email: null }) },
  "invalid_bad_numbers.xlsx": {
    guests: demoGuests,
    event: validEvent({ host_email: host, venue_capacity: 0, reminder_gap_minutes: "soon", rsvp_window_minutes: -5 }),
  },
  "invalid_duplicates.xlsx": {
    guests: [GUEST_HEADERS, ["G001", "A", addr("dup"), "No"], ["G001", "B", addr("dup"), "No"]],
    event: validEvent({ host_email: host }),
  },
  "invalid_event_two_rows.xlsx": { guests: demoGuests, event: [...validEvent({ host_email: host }), validEvent({ host_email: host })[1]] },
  "invalid_event_no_row.xlsx": { guests: demoGuests, event: [EVENT_HEADERS] },
};

for (const [name, spec] of Object.entries(files)) {
  buildWorkbook(spec).then((bytes) => {
    writeFileSync(path.join(out, name), bytes);
    console.log("wrote samples/" + name);
  });
}
writeFileSync(path.join(out, "not_a_spreadsheet.xlsx"), "this is plain text pretending to be a spreadsheet\n");
writeFileSync(path.join(out, "guests.csv"), "guest_id,name,email,vip\nG001,Neha,neha@example.com,Yes\n");
