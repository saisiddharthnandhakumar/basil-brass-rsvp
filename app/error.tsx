"use client";

export default function Error({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <>
      <h1 className="title">Something went wrong</h1>
      <p className="lede">This page couldn’t load. Any RSVP run already started keeps going in the background, and no extra emails were sent.</p>
      <p style={{ marginTop: 24, display: "flex", gap: 12 }}>
        <button className="btn btn-primary" onClick={reset}>
          Try again
        </button>
        <a className="btn" href="/">
          Back to upload
        </a>
      </p>
    </>
  );
}
