import { describe, expect, it } from "vitest";
import { allocateSeats, canonicalDietLabel, type GuestSnapshot } from "@/lib/allocate";
import { formatFinalReport } from "@/lib/report";

let order = 0;
function g(guestId: string, p: Partial<GuestSnapshot> = {}): GuestSnapshot {
  return {
    guestId,
    name: guestId,
    vip: false,
    rowOrder: order++,
    rsvpState: "pending",
    plusOnes: 0,
    dietary: [],
    decidedAt: null,
    ...p,
  };
}

describe("allocateSeats", () => {
  it("matches the brief's example output exactly", () => {
    order = 0;
    const a = allocateSeats(
      [
        g("G001", { rsvpState: "attending", plusOnes: 1, decidedAt: 1, dietary: [{ label: "veg", count: 1 }] }),
        g("G002", { rsvpState: "declined", decidedAt: 2 }),
        g("G003", { rsvpState: "attending", plusOnes: 0, decidedAt: 3 }),
        g("G004", { vip: true }),
      ],
      2,
    );
    expect(formatFinalReport(a)).toBe(
      [
        "G001 | ATTENDING | 2",
        "G002 | DECLINED | 0",
        "G003 | WAITLISTED | 0",
        "G004 | NO_REPLY | 0",
        "",
        "Total headcount: 2 (including plus-ones)",
        "",
        "Dietary requirements:",
        "Vegetarian: 1",
      ].join("\n"),
    );
    expect(a.vipNoReply).toEqual(["G004"]);
    expect(a.waitlisted).toEqual(["G003"]);
  });

  it("seats VIPs first even if they replied later", () => {
    order = 0;
    const a = allocateSeats(
      [g("A", { rsvpState: "attending", decidedAt: 1 }), g("V", { vip: true, rsvpState: "attending", decidedAt: 99 })],
      1,
    );
    expect(a.outcomes).toEqual([
      { guestId: "A", status: "WAITLISTED", count: 0 },
      { guestId: "V", status: "ATTENDING", count: 1 },
    ]);
  });

  it("uses reply order among non-VIPs, then sheet order on ties", () => {
    order = 0;
    const a = allocateSeats(
      [
        g("A", { rsvpState: "attending", decidedAt: 30 }),
        g("B", { rsvpState: "attending", decidedAt: 10 }),
        g("C", { rsvpState: "attending", decidedAt: 10 }),
      ],
      2,
    );
    expect(a.outcomes.map((o) => o.status)).toEqual(["WAITLISTED", "ATTENDING", "ATTENDING"]);
  });

  it("never splits a party and lets a smaller later party take leftover seats", () => {
    order = 0;
    const a = allocateSeats(
      [
        g("A", { rsvpState: "attending", plusOnes: 1, decidedAt: 1 }), // 2 seats
        g("B", { rsvpState: "attending", plusOnes: 3, decidedAt: 2 }), // 4 seats, doesn't fit
        g("C", { rsvpState: "attending", plusOnes: 0, decidedAt: 3 }), // 1 seat, fits
      ],
      3,
    );
    expect(a.outcomes.map((o) => `${o.guestId}:${o.status}:${o.count}`)).toEqual(["A:ATTENDING:2", "B:WAITLISTED:0", "C:ATTENDING:1"]);
    expect(a.totalHeadcount).toBe(3);
  });

  it("hits capacity exactly", () => {
    order = 0;
    const a = allocateSeats([g("A", { rsvpState: "attending", plusOnes: 4, decidedAt: 1 })], 5);
    expect(a.totalHeadcount).toBe(5);
  });

  it("more VIPs than seats: VIPs by reply order, extra VIPs waitlisted", () => {
    order = 0;
    const a = allocateSeats(
      [
        g("V1", { vip: true, rsvpState: "attending", decidedAt: 5 }),
        g("V2", { vip: true, rsvpState: "attending", decidedAt: 1 }),
        g("N", { rsvpState: "attending", decidedAt: 0 }),
      ],
      1,
    );
    expect(a.outcomes.map((o) => o.status)).toEqual(["WAITLISTED", "ATTENDING", "WAITLISTED"]);
  });

  it("maps unclear states to DECLINED and pending to NO_REPLY; only pending VIPs escalate", () => {
    order = 0;
    const a = allocateSeats(
      [
        g("U", { rsvpState: "unclear" }),
        g("CU", { rsvpState: "clarify_unclear" }),
        g("VD", { vip: true, rsvpState: "declined" }),
        g("VU", { vip: true, rsvpState: "unclear" }),
        g("P", { rsvpState: "pending" }),
      ],
      10,
    );
    expect(a.outcomes.map((o) => o.status)).toEqual(["DECLINED", "DECLINED", "DECLINED", "DECLINED", "NO_REPLY"]);
    expect(a.vipNoReply).toEqual([]);
  });

  it("counts dietary only for seated parties and prints None when empty", () => {
    order = 0;
    const a = allocateSeats(
      [
        g("A", { rsvpState: "attending", plusOnes: 1, decidedAt: 1, dietary: [{ label: "Vegetarian", count: 2 }] }),
        g("B", { rsvpState: "attending", decidedAt: 2, dietary: [{ label: "vegan", count: 1 }] }),
      ],
      2,
    );
    expect(a.dietary).toEqual([{ label: "Vegetarian", count: 2 }]);
    order = 0;
    expect(formatFinalReport(allocateSeats([g("A")], 5))).toContain("Dietary requirements:\nNone");
  });
});

describe("canonicalDietLabel", () => {
  it("normalises variants", () => {
    expect(canonicalDietLabel("veg")).toBe("Vegetarian");
    expect(canonicalDietLabel("Gluten free")).toBe("Gluten-free");
    expect(canonicalDietLabel("no restrictions")).toBe("");
    expect(canonicalDietLabel("shellfish allergy")).toBe("Shellfish Allergy");
  });
});
