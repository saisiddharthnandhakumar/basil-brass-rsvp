import ExcelJS from "exceljs";

export type RosterIssue = {
  code: string;
  message: string;
  sheet?: "Guests" | "Event";
  row?: number;
  guestId?: string;
};

export type RosterGuest = {
  guestId: string;
  name: string;
  email: string;
  vip: boolean;
  rowOrder: number;
};

export type RosterEvent = {
  eventId: string;
  eventName: string;
  venueCapacity: number;
  hostEmail: string;
  reminderGapMinutes: number;
  rsvpWindowMinutes: number;
};

export type Roster = { event: RosterEvent; guests: RosterGuest[] };

export type ParseResult =
  | { ok: true; roster: Roster; warnings: RosterIssue[] }
  | {
      ok: false;
      errors: RosterIssue[];
      warnings: RosterIssue[];
      /** Best-effort values so the host can still be told what went wrong. */
      eventId?: string;
      hostEmail?: string;
    };

export const MAX_UPLOAD_BYTES = 4 * 1024 * 1024;

const EMAIL_RE = /^[^\s@<>()[\]\\,;:"]+@[^\s@<>()[\]\\,;:"]+\.[^\s@<>()[\]\\,;:"]{2,}$/;

export function isValidEmail(value: string): boolean {
  return EMAIL_RE.test(value);
}

export function normaliseEmail(raw: string): string {
  return raw.trim().replace(/^mailto:/i, "").trim().toLowerCase();
}

function normaliseHeader(h: string): string {
  return h.trim().toLowerCase().replace(/[\s\-]+/g, "_");
}

/** Flatten any ExcelJS cell value (rich text, hyperlink, formula, date…) into a trimmed string. */
export function cellText(value: ExcelJS.CellValue): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "string") return value.trim();
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  if (value instanceof Date) return value.toISOString();
  if (typeof value === "object") {
    const v = value as unknown as Record<string, unknown>;
    if ("error" in v) return "";
    if ("result" in v) return cellText(v.result as ExcelJS.CellValue);
    if ("richText" in v && Array.isArray(v.richText)) {
      return (v.richText as { text: string }[]).map((r) => r.text).join("").trim();
    }
    if ("text" in v) {
      const t = v.text;
      if (typeof t === "string") return t.trim();
      return cellText(t as ExcelJS.CellValue);
    }
    if ("hyperlink" in v && typeof v.hyperlink === "string") return v.hyperlink.trim();
  }
  return String(value).trim();
}

type SheetTable = { headers: string[]; rows: { rowNumber: number; cells: Record<string, string> }[] };

function readTable(ws: ExcelJS.Worksheet): SheetTable {
  let headerRowNumber = 0;
  let headers: string[] = [];
  const rows: SheetTable["rows"] = [];
  ws.eachRow({ includeEmpty: false }, (row, rowNumber) => {
    const values: string[] = [];
    for (let c = 1; c <= Math.max(row.cellCount, ws.columnCount); c++) {
      values[c - 1] = cellText(row.getCell(c).value);
    }
    if (values.every((v) => v === "")) return;
    if (!headerRowNumber) {
      headerRowNumber = rowNumber;
      headers = values.map(normaliseHeader);
      return;
    }
    const cells: Record<string, string> = {};
    headers.forEach((h, i) => {
      if (h && !(h in cells)) cells[h] = values[i] ?? "";
    });
    rows.push({ rowNumber, cells });
  });
  return { headers, rows };
}

function findSheet(wb: ExcelJS.Workbook, name: string): ExcelJS.Worksheet | undefined {
  const target = name.toLowerCase();
  return wb.worksheets.find((ws) => ws.name.trim().toLowerCase() === target);
}

function parseVip(raw: string): boolean | null {
  const v = raw.trim().toLowerCase();
  if (["yes", "y", "true", "1", "vip"].includes(v)) return true;
  if (["no", "n", "false", "0", ""].includes(v)) return false;
  return null;
}

function parseNumber(raw: string): number | null {
  const v = raw.trim();
  if (v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

const GUEST_COLUMNS = ["guest_id", "name", "email", "vip"] as const;
const REQUIRED_GUEST_COLUMNS = ["guest_id", "email"] as const;
const EVENT_COLUMNS = [
  "event_id",
  "event_name",
  "venue_capacity",
  "host_email",
  "reminder_gap_minutes",
  "rsvp_window_minutes",
] as const;
const REQUIRED_EVENT_COLUMNS = EVENT_COLUMNS.filter((c) => c !== "event_name");

export async function parseRoster(
  data: ArrayBuffer | Uint8Array | null | undefined,
  fileName?: string,
): Promise<ParseResult> {
  const errors: RosterIssue[] = [];
  const warnings: RosterIssue[] = [];
  const fail = (extra: { eventId?: string; hostEmail?: string } = {}): ParseResult => ({
    ok: false,
    errors,
    warnings,
    ...extra,
  });

  if (!data || data.byteLength === 0) {
    errors.push({ code: "FILE_EMPTY", message: "The uploaded file is empty. Upload the filled-in .xlsx template." });
    return fail();
  }
  if (fileName && !/\.xlsx$/i.test(fileName.trim())) {
    errors.push({
      code: "FILE_TYPE",
      message: `“${fileName}” is not an .xlsx file. Upload the Excel template (.xlsx), not .xls, .csv or other formats.`,
    });
    return fail();
  }
  if (data.byteLength > MAX_UPLOAD_BYTES) {
    errors.push({ code: "FILE_TOO_LARGE", message: "The file is larger than 4 MB. Upload a single event's guest list." });
    return fail();
  }

  const wb = new ExcelJS.Workbook();
  try {
    const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
    // exceljs expects a Node Buffer
    await wb.xlsx.load(Buffer.from(bytes) as unknown as ExcelJS.Buffer);
  } catch {
    errors.push({
      code: "FILE_UNREADABLE",
      message: "The file could not be read as an Excel workbook. It may be corrupt, password-protected or not really .xlsx.",
    });
    return fail();
  }

  const guestSheet = findSheet(wb, "Guests");
  const eventSheet = findSheet(wb, "Event");
  if (!guestSheet) errors.push({ code: "MISSING_SHEET_GUESTS", message: "Missing sheet: Guests.", sheet: "Guests" });
  if (!eventSheet) errors.push({ code: "MISSING_SHEET_EVENT", message: "Missing sheet: Event.", sheet: "Event" });

  // ---------- Event sheet ----------
  let event: RosterEvent | null = null;
  let bestEventId: string | undefined;
  let bestHostEmail: string | undefined;

  if (eventSheet) {
    const table = readTable(eventSheet);
    const missingCols = REQUIRED_EVENT_COLUMNS.filter((c) => !table.headers.includes(c));
    if (table.headers.length === 0) {
      errors.push({ code: "EVENT_EMPTY", message: "The Event sheet is empty. Fill in the event details row.", sheet: "Event" });
    } else if (missingCols.length) {
      errors.push({
        code: "EVENT_MISSING_COLUMNS",
        message: `The Event sheet is missing column(s): ${missingCols.join(", ")}.`,
        sheet: "Event",
      });
    } else if (table.rows.length === 0) {
      errors.push({ code: "EVENT_NO_ROW", message: "Event details row is missing.", sheet: "Event" });
    } else {
      if (table.rows.length > 1) {
        errors.push({
          code: "EVENT_MULTIPLE_ROWS",
          message: `The Event sheet must describe exactly one event, but it has ${table.rows.length} rows.`,
          sheet: "Event",
        });
      }
      const { cells, rowNumber } = table.rows[0];
      const eventId = cells.event_id ?? "";
      const eventName = cells.event_name ?? "";
      const hostEmail = normaliseEmail(cells.host_email ?? "");
      const capacity = parseNumber(cells.venue_capacity ?? "");
      const gap = parseNumber(cells.reminder_gap_minutes ?? "");
      const window = parseNumber(cells.rsvp_window_minutes ?? "");
      const at = { sheet: "Event" as const, row: rowNumber };

      if (eventId) bestEventId = eventId;
      else errors.push({ code: "EVENT_ID_MISSING", message: "The event has no event_id.", ...at });

      if (!hostEmail) {
        errors.push({ code: "HOST_EMAIL_MISSING", message: "The event has no host_email, so there is no one to report to.", ...at });
      } else if (!isValidEmail(hostEmail)) {
        errors.push({ code: "HOST_EMAIL_INVALID", message: `host_email “${cells.host_email}” is not a valid email address.`, ...at });
      } else {
        bestHostEmail = hostEmail;
      }

      if (capacity === null || !Number.isInteger(capacity) || capacity <= 0) {
        errors.push({
          code: "CAPACITY_INVALID",
          message: `venue_capacity must be a whole number greater than 0 (got “${cells.venue_capacity ?? ""}”).`,
          ...at,
        });
      }
      if (gap === null || gap <= 0) {
        errors.push({
          code: "REMINDER_GAP_INVALID",
          message: `reminder_gap_minutes must be a number greater than 0 (got “${cells.reminder_gap_minutes ?? ""}”).`,
          ...at,
        });
      }
      if (window === null || window <= 0) {
        errors.push({
          code: "RSVP_WINDOW_INVALID",
          message: `rsvp_window_minutes must be a number greater than 0 (got “${cells.rsvp_window_minutes ?? ""}”).`,
          ...at,
        });
      }
      if (window !== null && window > 120) {
        warnings.push({
          code: "WINDOW_OVER_TWO_HOURS",
          message: `The RSVP window is ${window} minutes; the owner expects the final headcount within 2 hours.`,
          ...at,
        });
      }
      if (gap !== null && window !== null && gap > 0 && window > 0 && gap >= window) {
        warnings.push({
          code: "NO_REMINDERS_FIT",
          message: "reminder_gap_minutes is not shorter than the RSVP window, so no reminders will be sent.",
          ...at,
        });
      }
      if (!eventName) {
        warnings.push({ code: "EVENT_NAME_MISSING", message: "event_name is blank; emails will use the event ID instead.", ...at });
      }

      event = {
        eventId,
        eventName: eventName || eventId,
        venueCapacity: capacity ?? 0,
        hostEmail,
        reminderGapMinutes: gap ?? 0,
        rsvpWindowMinutes: window ?? 0,
      };
    }
  }

  // ---------- Guests sheet ----------
  const guests: RosterGuest[] = [];
  if (guestSheet) {
    const table = readTable(guestSheet);
    const missingCols = REQUIRED_GUEST_COLUMNS.filter((c) => !table.headers.includes(c));
    if (table.headers.length === 0 || (missingCols.length === 0 && table.rows.length === 0)) {
      errors.push({ code: "GUESTS_EMPTY", message: "Guest list is empty.", sheet: "Guests" });
    } else if (missingCols.length) {
      errors.push({
        code: "GUESTS_MISSING_COLUMNS",
        message: `The Guests sheet is missing column(s): ${missingCols.join(", ")}.`,
        sheet: "Guests",
      });
    } else {
      const seenIds = new Map<string, number>();
      const seenEmails = new Map<string, { row: number; guestId: string }>();
      for (const { cells, rowNumber } of table.rows) {
        const guestId = cells.guest_id ?? "";
        const name = cells.name ?? "";
        const email = normaliseEmail(cells.email ?? "");
        const vip = parseVip(cells.vip ?? "");
        const at = { sheet: "Guests" as const, row: rowNumber, guestId: guestId || undefined };
        const who = guestId ? `Row ${rowNumber} (${guestId})` : `Row ${rowNumber}`;
        let rowOk = true;

        if (!guestId) {
          errors.push({ code: "GUEST_ID_MISSING", message: `${who}: guest_id is missing.`, ...at });
          rowOk = false;
        } else if (seenIds.has(guestId)) {
          errors.push({
            code: "GUEST_ID_DUPLICATE",
            message: `${who}: guest_id ${guestId} is used twice (rows ${seenIds.get(guestId)} and ${rowNumber}).`,
            ...at,
          });
          rowOk = false;
        } else {
          seenIds.set(guestId, rowNumber);
        }

        if (!email) {
          errors.push({ code: "GUEST_EMAIL_MISSING", message: `${who}: email is missing.`, ...at });
          rowOk = false;
        } else if (!isValidEmail(email)) {
          errors.push({ code: "GUEST_EMAIL_INVALID", message: `${who}: “${cells.email}” is not a valid email address.`, ...at });
          rowOk = false;
        } else if (seenEmails.has(email)) {
          const prev = seenEmails.get(email)!;
          errors.push({
            code: "GUEST_EMAIL_DUPLICATE",
            message: `${who}: ${email} is also used by ${prev.guestId || `row ${prev.row}`}. Each guest needs their own email so replies can be matched.`,
            ...at,
          });
          rowOk = false;
        } else {
          seenEmails.set(email, { row: rowNumber, guestId });
        }

        if (vip === null) {
          errors.push({
            code: "GUEST_VIP_INVALID",
            message: `${who}: vip must be Yes or No (got “${cells.vip}”).`,
            ...at,
          });
          rowOk = false;
        }

        if (!name && guestId) {
          warnings.push({ code: "GUEST_NAME_MISSING", message: `${who}: name is blank; the invite will say “Hi there”.`, ...at });
        }

        if (rowOk) guests.push({ guestId, name, email, vip: vip === true, rowOrder: guests.length });
      }
    }
  }

  if (event && bestHostEmail && guests.some((g) => g.email === bestHostEmail)) {
    warnings.push({
      code: "HOST_IS_GUEST",
      message: "The host's email is also on the guest list. They will receive both guest emails and host reports.",
    });
  }

  if (errors.length || !event) {
    return fail({ eventId: bestEventId, hostEmail: bestHostEmail });
  }
  return { ok: true, roster: { event, guests }, warnings };
}

export { GUEST_COLUMNS, EVENT_COLUMNS };
