import { NextResponse } from "next/server";
import { advanceRun } from "@/lib/engine";
import { UUID_RE } from "@/lib/runs";

export const maxDuration = 300;

/** Manually advance a run (check the inbox, send anything due). Safe to call any number of times. */
export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID_RE.test(id)) return NextResponse.json({ status: "not_found" }, { status: 404 });
  try {
    const result = await advanceRun(id);
    if (result.status === "missing") return NextResponse.json({ status: "not_found" }, { status: 404 });
    return NextResponse.json(result);
  } catch (err) {
    console.error("[tick] failed", err);
    return NextResponse.json({ status: "error", message: err instanceof Error ? err.message : "Unknown error" }, { status: 500 });
  }
}
