import { NextResponse } from "next/server";
import { getRunView } from "@/lib/runs";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  try {
    const view = await getRunView(id);
    if (!view) return NextResponse.json({ status: "not_found", message: `No upload found with id ${id}.` }, { status: 404 });
    return NextResponse.json(view, { headers: { "cache-control": "no-store" } });
  } catch (err) {
    console.error("[runs/:id] failed", err);
    return NextResponse.json({ status: "error", message: "Could not load this run right now." }, { status: 500 });
  }
}
