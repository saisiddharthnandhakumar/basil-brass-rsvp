import type { Allocation } from "./allocate";

/**
 * The body of the host's “Final headcount” email, in the exact format the brief asks for:
 *   G001 | ATTENDING | 2
 * followed by the total headcount (plus-ones included) and a count of each dietary requirement.
 */
export function formatFinalReport(allocation: Allocation): string {
  const lines = allocation.outcomes.map((o) => `${o.guestId} | ${o.status} | ${o.count}`);
  lines.push("");
  lines.push(`Total headcount: ${allocation.totalHeadcount} (including plus-ones)`);
  lines.push("");
  lines.push("Dietary requirements:");
  if (allocation.dietary.length === 0) {
    lines.push("None");
  } else {
    for (const d of allocation.dietary) lines.push(`${d.label}: ${d.count}`);
  }
  return lines.join("\n");
}
