import Link from "next/link";

export default function NotFound() {
  return (
    <>
      <h1 className="title">Event not found</h1>
      <p className="lede">There is no upload with this link. It may have been typed wrong.</p>
      <p style={{ marginTop: 24 }}>
        <Link className="btn btn-primary" href="/">
          Upload a guest list
        </Link>
      </p>
    </>
  );
}
