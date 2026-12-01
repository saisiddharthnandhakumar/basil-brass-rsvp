import Link from "next/link";
import { UploadPanel } from "@/components/UploadPanel";
import { listRecentRuns } from "@/lib/runs";

export const dynamic = "force-dynamic";

const fmt = (iso: string) =>
  new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true }).format(
    new Date(iso),
  );

const RULES: [string, string][] = [
  ["Invite", "Every guest gets one email asking if they’re coming, how many they’re bringing, and any dietary needs."],
  ["Reminders", "Guests who stay silent get a reminder after the event’s gap, and a second one after that. Never more than two."],
  ["Unclear replies", "A “maybe” gets one clarifying email. Still unclear after that, the guest is counted as not attending."],
  ["Seats", "Plus-ones take seats. VIPs are seated first, then everyone else in the order they replied. A party is never split."],
  ["Full venue", "Anyone who doesn’t fit is emailed that they are on the waitlist."],
  ["Silent VIPs", "A VIP with no reply at close isn’t counted, and the host gets an ESCALATION email straight away."],
  ["Left alone", "Guests who decline or ask to stop are never emailed again. The caterer is never contacted."],
];

export default async function Home() {
  let runs: Awaited<ReturnType<typeof listRecentRuns>> = [];
  let loadError = false;
  try {
    runs = await listRecentRuns(6);
  } catch {
    loadError = true;
  }

  return (
    <>
      <div className="title-row">
        <div>
          <h1 className="title">New guest list</h1>
          <p className="lede">
            Upload one event’s roster. Each guest is emailed, chased and counted, and when the RSVP window closes the host gets{" "}
            <strong>one Final headcount email</strong> with seats and dietary needs.
          </p>
        </div>
        <div className="title-actions">
          <a className="btn" href="/BasilBrass_Input_Template.xlsx" download>
            <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
              <path d="M8 2v8M4.5 6.5 8 10l3.5-3.5M2.5 10.5v3h11v-3" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            Download template
          </a>
        </div>
      </div>

      <div className="grid">
        <section className="panel span-7 stretch" aria-labelledby="upload-h">
          <div className="panel-head">
            <h2 id="upload-h" className="panel-title">
              Upload the roster
            </h2>
            <span className="panel-meta">.xlsx, up to 4 MB</span>
          </div>
          <UploadPanel />
        </section>

        <section className="panel span-5" aria-labelledby="rules-h">
          <div className="panel-head">
            <h2 id="rules-h" className="panel-title">
              How each guest is handled
            </h2>
          </div>
          <dl className="rules">
            {RULES.map(([k, v]) => (
              <div className="rule" key={k}>
                <dt>{k}</dt>
                <dd>{v}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section className="panel span-12" aria-labelledby="recent-h">
          <div className="panel-head">
            <h2 id="recent-h" className="panel-title">
              Recent events
            </h2>
            <span className="panel-meta num">{runs.length ? `Latest ${runs.length}` : ""}</span>
          </div>
          {loadError ? (
            <p className="empty">Couldn’t load recent events right now. Uploading still works.</p>
          ) : runs.length === 0 ? (
            <p className="empty">No guest lists yet. The first upload will appear here with its live status.</p>
          ) : (
            <div className="table-wrap">
              <table className="responsive-table">
                <thead>
                  <tr>
                    <th>Event</th>
                    <th>Status</th>
                    <th className="num">Headcount</th>
                    <th className="num">RSVP window closes</th>
                  </tr>
                </thead>
                <tbody>
                  {runs.map((r) => {
                    const live = r.status === "active" || r.status === "closing";
                    return (
                      <tr key={r.id}>
                        <td>
                          <Link className="row-link" href={`/runs/${r.id}`}>
                            <span className="cell-main">{r.eventName}</span>
                            <span className="cell-sub" style={{ display: "block" }}>
                              {r.eventId} · uploaded {fmt(r.createdAt)}
                            </span>
                          </Link>
                        </td>
                        <td data-label="Status:">
                          <span className={`pill${live ? " pos" : ""}`}>{live ? "Collecting replies" : "Report sent"}</span>
                        </td>
                        <td className="num" data-label="Headcount:">
                          {r.totalHeadcount ?? <span className="dash">—</span>}
                        </td>
                        <td className="num" data-label="Closes:">
                          {fmt(r.closesAt)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </>
  );
}
