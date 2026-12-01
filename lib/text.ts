/** Convert a simple HTML email body to plain text. */
export function htmlToText(html: string): string {
  return html
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|li|tr|h\d)>/gi, "\n")
    .replace(/<blockquote[\s\S]*?<\/blockquote>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\n{3,}/g, "\n\n");
}

const CUT_MARKERS: RegExp[] = [
  /^On .{0,200}wrote:\s*$/im, // Gmail / Apple Mail
  /^On .{0,200}\n.{0,200}wrote:\s*$/im, // wrapped across two lines
  /^-{2,}\s*Original Message\s*-{2,}/im,
  /^-{2,}\s*Forwarded message\s*-{2,}/im,
  /^From:\s.+\n(Sent|Date):\s/im, // Outlook header block
  /^_{5,}\s*$/m,
  /^-- ?$/m, // standard signature delimiter
  /^Sent from my (iPhone|iPad|Android|phone|mobile|Samsung|Galaxy).*$/im,
  /^Get Outlook for .*$/im,
];

/** Keep only what the guest newly wrote: drop quoted history, signatures and client footers. */
export function cleanReplyText(raw: string): string {
  let text = raw.replace(/\r\n/g, "\n");
  for (const re of CUT_MARKERS) {
    const m = re.exec(text);
    if (m) text = text.slice(0, m.index);
  }
  text = text
    .split("\n")
    .filter((line) => !/^\s*>/.test(line))
    .join("\n");
  return text.replace(/\n{3,}/g, "\n\n").trim();
}
