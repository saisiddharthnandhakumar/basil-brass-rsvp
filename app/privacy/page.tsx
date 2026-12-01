import type { Metadata } from "next";

export const metadata: Metadata = { title: "Privacy · Basil & Brass RSVP desk" };

export default function Privacy() {
  return (
    <>
      <div className="head">
        <div>
          <h1 className="title">Privacy</h1>
          <p className="lede">How the Basil &amp; Brass RSVP desk handles the guest lists and emails it works with.</p>
        </div>
      </div>
      <div className="grid">
        <section className="panel s8" aria-labelledby="p-what">
          <h2 id="p-what" className="panel-title">
            What it stores
          </h2>
          <p style={{ marginTop: 12, lineHeight: "22px" }}>
            For each uploaded guest list it stores the event details and, for each guest, the ID, name, email address and VIP flag
            from the file, the emails it sent them and the text of their replies, so it can count RSVPs and produce the final
            headcount. Nothing else is collected and there are no tracking cookies.
          </p>
          <h2 className="panel-title" style={{ marginTop: 24 }}>
            How it uses Gmail
          </h2>
          <p style={{ marginTop: 12, lineHeight: "22px" }}>
            The desk uses one Gmail account owned by the agency to send RSVP emails to the guests on the list and reports to the
            event host named in the file, and to read guests’ replies in that same mailbox. It never reads any other mailbox,
            never emails anyone outside the guest list and the host, and never contacts the caterer. Guest replies are read by an
            AI model (Google Gemini) only to work out attendance, number of guests and dietary needs.
          </p>
          <h2 className="panel-title" style={{ marginTop: 24 }}>
            Sharing and deletion
          </h2>
          <p style={{ marginTop: 12, lineHeight: "22px" }}>
            Data is not sold or shared with anyone. A guest who replies “stop” is never emailed again. To have an event’s data
            deleted, contact the agency at the address that sent you the invite.
          </p>
        </section>
      </div>
    </>
  );
}
