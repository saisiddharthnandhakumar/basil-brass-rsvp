/**
 * Pure close-out logic: decide who gets a seat when the RSVP window closes.
 * No I/O here so it can be unit tested exhaustively.
 */

export type RsvpState = "pending" | "attending" | "declined" | "unclear" | "clarify_unclear";
export type FinalStatus = "ATTENDING" | "DECLINED" | "WAITLISTED" | "NO_REPLY";

export type DietaryItem = { label: string; count: number };

export type GuestSnapshot = {
  guestId: string;
  name: string;
  vip: boolean;
  rowOrder: number;
  rsvpState: RsvpState;
  plusOnes: number;
  dietary: DietaryItem[];
  /** ms epoch of the reply that set the current attending state (reply order). */
  decidedAt: number | null;
};

export type GuestOutcome = {
  guestId: string;
  status: FinalStatus;
  count: number;
};

export type Allocation = {
  outcomes: GuestOutcome[]; // in sheet (rowOrder) order
  totalHeadcount: number;
  dietary: DietaryItem[];
  waitlisted: string[];
  vipNoReply: string[];
};

export function finalStatusForUnseated(state: RsvpState): FinalStatus {
  switch (state) {
    case "pending":
      return "NO_REPLY";
    case "attending":
      return "WAITLISTED";
    default:
      // declined, still-unclear after one clarification, or never answered the clarification
      return "DECLINED";
  }
}

/** Seat order: VIPs first, then everyone else; within each group by reply time, then sheet order. */
export function priorityOrder(a: GuestSnapshot, b: GuestSnapshot): number {
  if (a.vip !== b.vip) return a.vip ? -1 : 1;
  const ta = a.decidedAt ?? Number.MAX_SAFE_INTEGER;
  const tb = b.decidedAt ?? Number.MAX_SAFE_INTEGER;
  if (ta !== tb) return ta - tb;
  return a.rowOrder - b.rowOrder;
}

export function allocateSeats(guests: GuestSnapshot[], capacity: number): Allocation {
  const seated = new Map<string, number>();
  let remaining = Math.max(0, Math.floor(capacity));

  const candidates = guests.filter((g) => g.rsvpState === "attending").sort(priorityOrder);
  for (const g of candidates) {
    const party = 1 + Math.max(0, Math.floor(g.plusOnes));
    // A party is seated whole or not at all. If it does not fit we keep going:
    // a later, smaller party may still fit in the seats that are left.
    if (party <= remaining) {
      seated.set(g.guestId, party);
      remaining -= party;
    }
  }

  const ordered = [...guests].sort((a, b) => a.rowOrder - b.rowOrder);
  const outcomes: GuestOutcome[] = ordered.map((g) => {
    const count = seated.get(g.guestId);
    if (count !== undefined) return { guestId: g.guestId, status: "ATTENDING", count };
    return { guestId: g.guestId, status: finalStatusForUnseated(g.rsvpState), count: 0 };
  });

  const totalHeadcount = outcomes.reduce((sum, o) => sum + o.count, 0);
  if (totalHeadcount > capacity) {
    throw new Error(`Invariant broken: headcount ${totalHeadcount} exceeds capacity ${capacity}`);
  }

  const dietTotals = new Map<string, number>();
  for (const g of ordered) {
    if (!seated.has(g.guestId)) continue;
    for (const d of g.dietary) {
      const label = canonicalDietLabel(d.label);
      if (!label) continue;
      dietTotals.set(label, (dietTotals.get(label) ?? 0) + Math.max(1, Math.floor(d.count || 1)));
    }
  }
  const dietary = [...dietTotals.entries()]
    .map(([label, count]) => ({ label, count }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));

  return {
    outcomes,
    totalHeadcount,
    dietary,
    waitlisted: outcomes.filter((o) => o.status === "WAITLISTED").map((o) => o.guestId),
    vipNoReply: ordered.filter((g) => g.vip && g.rsvpState === "pending").map((g) => g.guestId),
  };
}

const DIET_ALIASES: [RegExp, string][] = [
  [/^(veg|vegetarian|veggie|pure veg|eggetarian)$/i, "Vegetarian"],
  [/^vegan$/i, "Vegan"],
  [/^jain$/i, "Jain"],
  [/^(gluten[\s-]?free|coeliac|celiac|no gluten)$/i, "Gluten-free"],
  [/^(nut allergy|nut-free|nut free|no nuts|peanut allergy|tree nut allergy)$/i, "Nut allergy"],
  [/^(lactose[\s-]?free|lactose intolerant|dairy[\s-]?free|no dairy)$/i, "Dairy-free"],
  [/^halal$/i, "Halal"],
  [/^kosher$/i, "Kosher"],
  [/^(pescatarian|pescetarian)$/i, "Pescatarian"],
  [/^(diabetic|sugar[\s-]?free|no sugar)$/i, "Diabetic"],
  [/^(non[\s-]?veg|non[\s-]?vegetarian|none|no|nil|n\/a|na|nothing|no restrictions)$/i, ""],
];

/** Collapse spelling variants into one label; returns "" for “no requirement”. */
export function canonicalDietLabel(raw: string): string {
  const t = raw.trim().replace(/\s+/g, " ");
  if (!t) return "";
  for (const [re, label] of DIET_ALIASES) if (re.test(t)) return label;
  return t
    .toLowerCase()
    .split(" ")
    .map((w) => (w ? w[0].toUpperCase() + w.slice(1) : w))
    .join(" ");
}
