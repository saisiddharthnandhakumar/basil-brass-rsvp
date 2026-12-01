import Link from "next/link";
import { UploadPanel } from "@/components/UploadPanel";
import { listRecentRuns } from "@/lib/runs";

export const dynamic = "force-dynamic";

const fmt = (iso: string) =>
  new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true }).format(
    new Date(iso),
  );

const GUEST_COLS = ["guest_id", "name", "email", "vip"];
const EVENT_COLS = ["event_id", "event_name", "venue_capacity", "host_email", "reminder_gap_minutes", "rsvp_window_minutes"];

/** What happens after an upload, in the order the host will see it. */
const FLOW: [string, string][] = [
  ["Invites go out", "Each guest is asked if they’re coming, how many they’re bringing, and any dietary needs."],
  ["Silent guests are chased", "A reminder after the event’s gap, and one more after that. Never more than two."],
  ["Replies are read", "A “maybe” gets one clarifying email. Anyone who says no or “stop” is never emailed again."],
  ["The window closes", "VIPs are seated first, then everyone else in reply order. Whoever doesn’t fit is told they’re on the waitlist."],
  ["The host gets the report", "One Final headcount email, plus an ESCALATION for any VIP who never replied. Never the caterer."],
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
      <div className="head">
        <div>
          <h1 className="title">Upload an event’s guest list</h1>
          <p className="lede">
            Every guest is emailed, chased and counted. When the RSVP window closes, the host gets <strong>one Final headcount email</strong> with
            seats and dietary needs.
          </p>
        </div>
      </div>

      <div className="grid">
        <section className="panel s8 stretch" aria-labelledby="upload-h">
          <div className="panel-head">
            <h2 id="upload-h" className="panel-title">
              Guest list
            </h2>
            <span className="panel-meta">One .xlsx file per event, up to 4 MB</span>
          </div>
          <UploadPanel />
        </section>

        <section className="panel s4 stretch" aria-labelledby="needs-h">
          <div className="panel-head">
            <h2 id="needs-h" className="panel-title">
              What the file needs
            </h2>
          </div>
          <div className="sheets">
            <div>
              <p className="sheet-name">A sheet called Guests</p>
              <p className="sheet-desc">One row per guest. Every guest needs an email; vip is Yes or No.</p>
              <div className="cols">
                {GUEST_COLS.map((c) => (
                  <span key={c} className="col-chip">
                    {c}
                  </span>
                ))}
              </div>
            </div>
            <div>
              <p className="sheet-name">A sheet called Event</p>
              <p className="sheet-desc">Exactly one row. Times are in minutes; the window is counted from the upload.</p>
              <div className="cols">
                {EVENT_COLS.map((c) => (
                  <span key={c} className="col-chip">
                    {c}
                  </span>
                ))}
              </div>
            </div>
          </div>
          <div className="needs-foot">
            <a className="btn" href="/BasilBrass_Input_Template.xlsx" download>
              <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
                <path d="M8 2v8M4.5 6.5 8 10l3.5-3.5M2.5 10.5v3h11v-3" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              Download the template
            </a>
          </div>
        </section>

        <section className="panel s12" aria-labelledby="flow-h">
          <div className="panel-head">
            <h2 id="flow-h" className="panel-title">
              What happens after you upload
            </h2>
            <span className="panel-meta">No one on the team has to chase a guest</span>
          </div>
          <ol className="flow">
            {FLOW.map(([name, desc]) => (
              <li key={name}>
                <p className="flow-name">{name}</p>
                <p className="flow-desc">{desc}</p>
              </li>
            ))}
          </ol>
        </section>

        <section className="panel s12" aria-labelledby="recent-h">
          <div className="panel-head">
            <h2 id="recent-h" className="panel-title">
              Recent events
            </h2>
            <span className="panel-meta num">{runs.length ? `Latest ${runs.length}` : ""}</span>
          </div>
          {loadError ? (
            <p className="empty">Couldn’t load recent events right now. Uploading still works.</p>
          ) : runs.length === 0 ? (
            <p className="empty">No guest lists yet. Your first upload will appear here with its live status.</p>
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
                            <span className="cell-sub">
                              {r.eventId} · uploaded {fmt(r.createdAt)}
                            </span>
                          </Link>
                        </td>
                        <td data-label="Status:">
                          <span className={`pill${live ? " live" : ""}`}>{live ? "Collecting replies" : "Report sent"}</span>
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
