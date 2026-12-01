/**
 * Minimal Gmail REST client (OAuth2 refresh-token flow), no SDK.
 * Env: GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REFRESH_TOKEN, GMAIL_SENDER_ADDRESS
 */

const API = "https://gmail.googleapis.com/gmail/v1/users/me";

export class GmailError extends Error {
  constructor(
    message: string,
    public status: number,
    public retryable: boolean,
  ) {
    super(message);
  }
}

export function gmailConfigured(): boolean {
  return Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET && process.env.GOOGLE_REFRESH_TOKEN);
}

let cachedToken: { token: string; expiresAt: number } | null = null;

async function accessToken(): Promise<string> {
  if (cachedToken && cachedToken.expiresAt > Date.now() + 60_000) return cachedToken.token;
  if (!gmailConfigured()) throw new GmailError("Gmail is not configured (missing GOOGLE_* env vars)", 0, false);
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: process.env.GOOGLE_CLIENT_ID!,
      client_secret: process.env.GOOGLE_CLIENT_SECRET!,
      refresh_token: process.env.GOOGLE_REFRESH_TOKEN!,
      grant_type: "refresh_token",
    }),
  });
  const json = (await res.json().catch(() => ({}))) as { access_token?: string; expires_in?: number; error?: string; error_description?: string };
  if (!res.ok || !json.access_token) {
    throw new GmailError(
      `Google token refresh failed: ${json.error ?? res.status} ${json.error_description ?? ""}`.trim(),
      res.status,
      res.status >= 500,
    );
  }
  cachedToken = { token: json.access_token, expiresAt: Date.now() + (json.expires_in ?? 3600) * 1000 };
  return cachedToken.token;
}

async function gmail<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = await accessToken();
  const res = await fetch(`${API}${path}`, {
    ...init,
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json", ...(init.headers ?? {}) },
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    if (res.status === 401) cachedToken = null;
    throw new GmailError(`Gmail ${init.method ?? "GET"} ${path.split("?")[0]} → ${res.status}: ${text.slice(0, 300)}`, res.status, res.status === 429 || res.status >= 500 || res.status === 401);
  }
  return (await res.json()) as T;
}

/* ---------------------------- sending ---------------------------- */

function b64url(input: string | Uint8Array): string {
  return Buffer.from(input).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** RFC 2047 encode a header value if it has non-ASCII characters. */
function encodeHeader(value: string): string {
  // eslint-disable-next-line no-control-regex
  if (/^[\x00-\x7F]*$/.test(value)) return value;
  return `=?UTF-8?B?${Buffer.from(value, "utf8").toString("base64")}?=`;
}

function stripHeaderBreaks(v: string): string {
  return v.replace(/[\r\n]+/g, " ");
}

export type OutgoingMail = {
  to: string;
  subject: string;
  text: string;
  threadId?: string | null;
  inReplyTo?: string | null;
};

export type SentMail = { id: string; threadId: string };

export function senderAddress(): string {
  return (process.env.GMAIL_SENDER_ADDRESS ?? "").trim().toLowerCase();
}

export async function sendMail(mail: OutgoingMail): Promise<SentMail> {
  const fromName = process.env.MAIL_FROM_NAME || "Basil & Brass Events";
  const sender = senderAddress();
  const headers = [
    `From: "${fromName.replace(/"/g, "")}"${sender ? ` <${sender}>` : ""}`,
    `To: ${stripHeaderBreaks(mail.to)}`,
    `Subject: ${encodeHeader(stripHeaderBreaks(mail.subject))}`,
    "MIME-Version: 1.0",
    'Content-Type: text/plain; charset="UTF-8"',
    "Content-Transfer-Encoding: base64",
  ];
  if (mail.inReplyTo) {
    headers.push(`In-Reply-To: ${mail.inReplyTo}`, `References: ${mail.inReplyTo}`);
  }
  const body = Buffer.from(mail.text, "utf8")
    .toString("base64")
    .replace(/.{76}/g, "$&\r\n");
  const raw = `${headers.join("\r\n")}\r\n\r\n${body}`;
  const payload: { raw: string; threadId?: string } = { raw: b64url(raw) };
  if (mail.threadId) payload.threadId = mail.threadId;
  return gmail<SentMail>("/messages/send", { method: "POST", body: JSON.stringify(payload) });
}

/* ---------------------------- reading ---------------------------- */

type GmailHeader = { name: string; value: string };
type GmailPart = {
  mimeType?: string;
  filename?: string;
  headers?: GmailHeader[];
  body?: { data?: string; size?: number };
  parts?: GmailPart[];
};
type GmailMessageRaw = {
  id: string;
  threadId: string;
  internalDate: string;
  labelIds?: string[];
  snippet?: string;
  payload?: GmailPart;
};

export type InboxMessage = {
  id: string;
  threadId: string;
  internalDate: number;
  labelIds: string[];
  headers: Record<string, string>;
  from: string; // bare lowercased address
  subject: string;
  text: string; // plain text (html converted if needed), not yet cleaned of quotes
  html: string;
};

export async function listMessageIds(query: string, max = 500): Promise<{ id: string; threadId: string }[]> {
  const out: { id: string; threadId: string }[] = [];
  let pageToken: string | undefined;
  do {
    const params = new URLSearchParams({ q: query, maxResults: "100" });
    if (pageToken) params.set("pageToken", pageToken);
    const res = await gmail<{ messages?: { id: string; threadId: string }[]; nextPageToken?: string }>(`/messages?${params}`);
    out.push(...(res.messages ?? []));
    pageToken = res.nextPageToken;
  } while (pageToken && out.length < max);
  return out;
}

function decodeData(data?: string): string {
  if (!data) return "";
  return Buffer.from(data.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8");
}

function collectBodies(part: GmailPart | undefined, acc: { text: string[]; html: string[] }) {
  if (!part) return;
  const type = (part.mimeType ?? "").toLowerCase();
  if (part.filename) return; // attachment
  if (type === "text/plain" && part.body?.data) acc.text.push(decodeData(part.body.data));
  else if (type === "text/html" && part.body?.data) acc.html.push(decodeData(part.body.data));
  for (const p of part.parts ?? []) collectBodies(p, acc);
}

export function parseAddress(value: string): string {
  const m = value.match(/<([^>]+)>/);
  return (m ? m[1] : value).trim().toLowerCase();
}

export async function getMessage(id: string): Promise<InboxMessage> {
  const raw = await gmail<GmailMessageRaw>(`/messages/${id}?format=full`);
  const headers: Record<string, string> = {};
  for (const h of raw.payload?.headers ?? []) headers[h.name.toLowerCase()] = h.value;
  const acc = { text: [] as string[], html: [] as string[] };
  collectBodies(raw.payload, acc);
  return {
    id: raw.id,
    threadId: raw.threadId,
    internalDate: Number(raw.internalDate),
    labelIds: raw.labelIds ?? [],
    headers,
    from: parseAddress(headers["from"] ?? ""),
    subject: headers["subject"] ?? "",
    text: acc.text.join("\n"),
    html: acc.html.join("\n"),
  };
}

/** Headers only (no body), so unrelated mail in the mailbox is never read. */
export async function getMessageMeta(id: string): Promise<Omit<InboxMessage, "text" | "html">> {
  const names = ["From", "Subject", "Auto-Submitted", "Precedence", "X-Autoreply", "X-Autorespond"];
  const qs = names.map((n) => `metadataHeaders=${encodeURIComponent(n)}`).join("&");
  const raw = await gmail<GmailMessageRaw>(`/messages/${id}?format=metadata&${qs}`);
  const headers: Record<string, string> = {};
  for (const h of raw.payload?.headers ?? []) headers[h.name.toLowerCase()] = h.value;
  return {
    id: raw.id,
    threadId: raw.threadId,
    internalDate: Number(raw.internalDate),
    labelIds: raw.labelIds ?? [],
    headers,
    from: parseAddress(headers["from"] ?? ""),
    subject: headers["subject"] ?? "",
  };
}

export async function getMessageIdHeader(id: string): Promise<string | null> {
  const raw = await gmail<GmailMessageRaw>(`/messages/${id}?format=metadata&metadataHeaders=Message-ID`);
  const h = raw.payload?.headers?.find((x) => x.name.toLowerCase() === "message-id");
  return h?.value ?? null;
}

export async function getProfile(): Promise<{ emailAddress: string; messagesTotal: number }> {
  return gmail("/profile");
}
