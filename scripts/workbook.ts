import ExcelJS from "exceljs";

export type Cell = string | number | boolean | null;

export const GUEST_HEADERS = ["guest_id", "name", "email", "vip"];
export const EVENT_HEADERS = [
  "event_id",
  "event_name",
  "venue_capacity",
  "host_email",
  "reminder_gap_minutes",
  "rsvp_window_minutes",
];

/** Build an .xlsx in memory. Pass `null` for a sheet to leave it out entirely. */
export async function buildWorkbook(opts: {
  guests?: Cell[][] | null;
  event?: Cell[][] | null;
  guestSheetName?: string;
  eventSheetName?: string;
}): Promise<Uint8Array> {
  const wb = new ExcelJS.Workbook();
  if (opts.guests !== null) {
    const ws = wb.addWorksheet(opts.guestSheetName ?? "Guests");
    for (const row of opts.guests ?? [GUEST_HEADERS]) ws.addRow(row);
  }
  if (opts.event !== null) {
    const ws = wb.addWorksheet(opts.eventSheetName ?? "Event");
    for (const row of opts.event ?? [EVENT_HEADERS]) ws.addRow(row);
  }
  if (wb.worksheets.length === 0) wb.addWorksheet("Sheet1");
  const buf = await wb.xlsx.writeBuffer();
  return new Uint8Array(buf as ArrayBuffer);
}

export const validEvent = (overrides: Partial<Record<string, Cell>> = {}): Cell[][] => {
  const base: Record<string, Cell> = {
    event_id: "EV-01",
    event_name: "Annual Client Dinner",
    venue_capacity: 60,
    host_email: "host@example.com",
    reminder_gap_minutes: 15,
    rsvp_window_minutes: 45,
    ...overrides,
  };
  return [EVENT_HEADERS, EVENT_HEADERS.map((h) => base[h] ?? null)];
};

export const validGuests = (n = 3): Cell[][] => [
  GUEST_HEADERS,
  ...Array.from({ length: n }, (_, i) => {
    const id = `G${String(i + 1).padStart(3, "0")}`;
    return [id, `Guest ${i + 1}`, `guest${i + 1}@example.com`, i === 0 ? "Yes" : "No"];
  }),
];
