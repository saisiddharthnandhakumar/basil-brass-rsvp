"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";

type Issue = { code: string; message: string };
type Result =
  | { kind: "idle" }
  | { kind: "sending" }
  | { kind: "rejected"; message: string; errors: Issue[]; hostNotified: boolean }
  | { kind: "error"; message: string };

export function UploadPanel() {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [over, setOver] = useState(false);
  const [result, setResult] = useState<Result>({ kind: "idle" });

  function choose(f: File | null | undefined) {
    if (!f) return;
    setFile(f);
    setResult({ kind: "idle" });
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!file) {
      inputRef.current?.click();
      return;
    }
    setResult({ kind: "sending" });
    const body = new FormData();
    body.append("file", file);
    try {
      const res = await fetch("/api/runs", { method: "POST", body, headers: { accept: "application/json" } });
      const json = await res.json().catch(() => null);
      if (res.status === 201 && json?.runId) {
        router.push(`/runs/${json.runId}`);
        router.refresh();
        return;
      }
      if (json?.status === "rejected") {
        setResult({ kind: "rejected", message: json.message, errors: json.errors ?? [], hostNotified: Boolean(json.hostNotified) });
      } else {
        setResult({ kind: "error", message: json?.message ?? `The upload failed (HTTP ${res.status}). Nothing was sent to guests.` });
      }
    } catch {
      setResult({ kind: "error", message: "Could not reach the server. Check your connection and try again. Nothing was sent to guests." });
    }
  }

  const sending = result.kind === "sending";

  return (
    <form className="upload-form" action="/api/runs" method="post" encType="multipart/form-data" onSubmit={submit} noValidate>
      <label
        className={`drop${over ? " over" : ""}`}
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          choose(e.dataTransfer.files?.[0]);
        }}
      >
        <input
          ref={inputRef}
          type="file"
          name="file"
          accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          aria-describedby="drop-help"
          onChange={(e) => choose(e.target.files?.[0])}
        />
        <span>
          <svg className="drop-icon" viewBox="0 0 40 40" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
            <path d="M11 5h13l8 8v22H11z" strokeLinejoin="round" />
            <path d="M24 5v8h8" strokeLinejoin="round" />
            <path d="M15.5 20h11M15.5 25h11M15.5 30h7M21 17v16" strokeLinecap="round" />
          </svg>
          <span className="drop-title" style={{ display: "block" }}>
            {file ? "Ready to send" : "Drop the guest list here"}
          </span>
          <span id="drop-help" className="drop-sub" style={{ display: "block" }}>
            {file ? "Check it is the right event, then start the run." : "or click to choose an .xlsx file with a Guests sheet and an Event sheet"}
          </span>
          {file && (
            <span className="file-chip">
              {file.name}
              <span className="muted num">{(file.size / 1024).toFixed(1)} KB</span>
            </span>
          )}
        </span>
      </label>

      <div className="upload-actions">
        <p className="upload-note">
          The file is checked first. If anything is wrong, the host is told what to fix and no guest is emailed.
        </p>
        <button type="submit" className="btn btn-primary btn-lg" disabled={sending}>
          {sending ? "Checking and sending…" : file ? "Start RSVP run" : "Choose a file"}
        </button>
      </div>

      <div aria-live="polite">
        {result.kind === "rejected" && (
          <div className="notice notice-neg" role="alert">
            <p className="notice-title">Upload rejected. No emails went to guests.</p>
            <p>{result.hostNotified ? "The host has been emailed this list of fixes." : "Fix these and upload again:"}</p>
            <ol>
              {result.errors.map((e, i) => (
                <li key={i}>{e.message}</li>
              ))}
            </ol>
          </div>
        )}
        {result.kind === "error" && (
          <div className="notice notice-neg" role="alert">
            <p className="notice-title">Upload failed</p>
            <p>{result.message}</p>
          </div>
        )}
      </div>
    </form>
  );
}
