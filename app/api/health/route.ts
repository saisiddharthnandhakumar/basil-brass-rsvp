import { NextResponse } from "next/server";
import { sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { getProfile, gmailConfigured } from "@/lib/gmail";

export const dynamic = "force-dynamic";

/** Read-only checks: database reachable, Gmail token valid, Gemini key present. Sends nothing. */
export async function GET() {
  const checks: Record<string, { ok: boolean; detail?: string }> = {};

  try {
    await db().execute(sql`select 1`);
    checks.database = { ok: true };
  } catch (err) {
    checks.database = { ok: false, detail: err instanceof Error ? err.message : "unreachable" };
  }

  if (!gmailConfigured()) {
    checks.gmail = { ok: false, detail: "GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET / GOOGLE_REFRESH_TOKEN not set" };
  } else {
    try {
      const p = await getProfile();
      checks.gmail = { ok: true, detail: p.emailAddress };
    } catch (err) {
      checks.gmail = { ok: false, detail: err instanceof Error ? err.message : "token refresh failed" };
    }
  }

  checks.ai = process.env.GOOGLE_GENERATIVE_AI_API_KEY
    ? { ok: true, detail: process.env.GEMINI_MODEL || "gemini-flash-lite-latest" }
    : { ok: false, detail: "GOOGLE_GENERATIVE_AI_API_KEY not set; keyword fallback will be used" };

  const ok = checks.database.ok && checks.gmail.ok;
  return NextResponse.json({ ok, checks }, { status: 200, headers: { "cache-control": "no-store" } });
}
