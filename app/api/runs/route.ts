import { NextResponse, after } from "next/server";
import { start } from "workflow/api";
import { parseRoster, MAX_UPLOAD_BYTES, type RosterIssue } from "@/lib/roster";
import { createRun, listRecentRuns } from "@/lib/runs";
import { gmailConfigured, sendMail, senderAddress } from "@/lib/gmail";
import { hostSubjects, rejectedEmail } from "@/lib/emails";
import { advanceRun } from "@/lib/engine";
import { rsvpWorkflow } from "@/workflows/rsvp";

export const maxDuration = 60;

function wantsHtml(req: Request) {
  const accept = req.headers.get("accept") ?? "";
  return accept.includes("text/html") && !accept.includes("application/json");
}

function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

function rejected(req: Request, errors: RosterIssue[], warnings: RosterIssue[], hostNotified: boolean, status = 400) {
  const body = {
    status: "rejected" as const,
    message: "The guest list could not be processed. No emails were sent to guests.",
    hostNotified,
    errors,
    warnings,
  };
  if (wantsHtml(req)) {
    const items = errors.map((e) => `<li>${escapeHtml(e.message)}</li>`).join("");
    return new Response(
      `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Upload rejected</title><body style="font-family:system-ui;max-width:640px;margin:48px auto;padding:0 16px"><h1>Upload rejected</h1><p>${escapeHtml(body.message)}</p><ul>${items}</ul><p><a href="/">Back to upload</a></p></body>`,
      { status, headers: { "content-type": "text/html; charset=utf-8" } },
    );
  }
  return NextResponse.json(body, { status });
}

/** Pull the uploaded file out of whatever the client sent: multipart (any field, `file` preferred) or a raw body. */
async function readUpload(req: Request): Promise<{ bytes: Uint8Array | null; fileName?: string; error?: RosterIssue }> {
  const type = req.headers.get("content-type") ?? "";
  const len = Number(req.headers.get("content-length") ?? 0);
  if (len > MAX_UPLOAD_BYTES + 64 * 1024) {
    return { bytes: null, error: { code: "FILE_TOO_LARGE", message: "The file is larger than 4 MB. Upload a single event's guest list." } };
  }
  if (type.includes("multipart/form-data")) {
    let form: FormData;
    try {
      form = await req.formData();
    } catch {
      return { bytes: null, error: { code: "BAD_REQUEST", message: "Could not read the upload. Send the .xlsx as multipart/form-data in a field called “file”." } };
    }
    let file = form.get("file");
    if (!(file instanceof File)) file = [...form.values()].find((v): v is File => v instanceof File) ?? null;
    if (!(file instanceof File)) {
      return { bytes: null, error: { code: "NO_FILE", message: "No file was uploaded. Attach the .xlsx guest list in a field called “file”." } };
    }
    return { bytes: new Uint8Array(await file.arrayBuffer()), fileName: file.name || undefined };
  }
  const buf = new Uint8Array(await req.arrayBuffer().catch(() => new ArrayBuffer(0)));
  if (!buf.byteLength) {
    return { bytes: null, error: { code: "NO_FILE", message: "No file was uploaded. Attach the .xlsx guest list in a field called “file”." } };
  }
  const nameHeader = req.headers.get("x-file-name") ?? undefined;
  return { bytes: buf, fileName: nameHeader };
}

export async function POST(req: Request) {
  try {
    const upload = await readUpload(req);
    if (upload.error) return rejected(req, [upload.error], [], false);

    const result = await parseRoster(upload.bytes, upload.fileName);

    if (!result.ok) {
      // Tell the host what's wrong (if we know who they are). Nothing goes to guests.
      let hostNotified = false;
      if (result.hostEmail && gmailConfigured()) {
        try {
          await sendMail({
            to: result.hostEmail,
            subject: hostSubjects.rejected(result.eventId),
            text: rejectedEmail(result.errors, upload.fileName),
          });
          hostNotified = true;
        } catch (err) {
          console.error("[upload] could not email host about rejection", err);
        }
      }
      return rejected(req, result.errors, result.warnings, hostNotified);
    }

    const warnings = [...result.warnings];
    const sender = senderAddress();
    if (sender && result.roster.guests.some((g) => g.email === sender)) {
      warnings.push({
        code: "GUEST_IS_SENDER",
        message: `A guest uses the system's own address (${sender}); their replies cannot be told apart from our sent mail.`,
      });
    }
    if (!gmailConfigured()) {
      return NextResponse.json(
        {
          status: "error",
          message: "The email service is not configured on the server, so the RSVP process cannot start. No emails were sent.",
          errors: [{ code: "EMAIL_NOT_CONFIGURED", message: "Gmail credentials are missing on the server." }],
        },
        { status: 503 },
      );
    }

    const run = await createRun(result.roster, warnings);

    try {
      await start(rsvpWorkflow, [run.id]);
    } catch (err) {
      console.error("[upload] workflow start failed, falling back to inline first tick", err);
      after(() => advanceRun(run.id).catch((e) => console.error("[upload] fallback advance failed", e)));
    }

    const origin = new URL(req.url).origin;
    const body = {
      status: "accepted" as const,
      message: `Invites are going out to ${result.roster.guests.length} guest(s). The final headcount will be emailed to the host when the RSVP window closes.`,
      runId: run.id,
      eventId: run.eventId,
      eventName: run.eventName,
      guestCount: result.roster.guests.length,
      venueCapacity: run.venueCapacity,
      startedAt: run.startedAt.toISOString(),
      closesAt: run.closesAt.toISOString(),
      statusUrl: `${origin}/runs/${run.id}`,
      apiUrl: `${origin}/api/runs/${run.id}`,
      warnings,
    };
    if (wantsHtml(req)) return NextResponse.redirect(body.statusUrl, 303);
    return NextResponse.json(body, { status: 201 });
  } catch (err) {
    console.error("[upload] unexpected error", err);
    return NextResponse.json(
      {
        status: "error",
        message: "Something went wrong on our side while processing the upload. No emails were sent to guests. Please try again.",
        errors: [{ code: "INTERNAL", message: err instanceof Error ? err.message : "Unknown error" }],
      },
      { status: 500 },
    );
  }
}

export async function GET() {
  try {
    return NextResponse.json({ runs: await listRecentRuns(20) });
  } catch (err) {
    return NextResponse.json({ runs: [], error: err instanceof Error ? err.message : "Unknown error" }, { status: 200 });
  }
}
