import Link from "next/link";

/** A basil leaf over a brass ring: the agency's two words as one mark. */
export function BrandMark({ className = "brand-mark" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 32 32" aria-hidden="true">
      <circle cx="16" cy="16" r="14" fill="none" stroke="#b08a3e" strokeWidth="2" />
      <path d="M9.5 21.5c0-7.2 5.1-12.1 13-12.5-0.3 7.9-5.3 13-12.5 13" fill="#2f6e3b" />
      <path d="M9.5 21.5 18.5 13" stroke="#eef5ef" strokeWidth="1.4" strokeLinecap="round" />
    </svg>
  );
}

export function Brand() {
  return (
    <Link href="/" className="brand" aria-label="Basil & Brass RSVP desk, home">
      <BrandMark />
      <span>
        <span className="brand-name" translate="no" style={{ display: "block" }}>
          Basil &amp; Brass
        </span>
        <span className="brand-scope">RSVP desk · Pune</span>
      </span>
    </Link>
  );
}
