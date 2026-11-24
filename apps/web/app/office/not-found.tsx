import Link from "next/link";

export default function NotFound() {
  return (
    <main>
      <div className="card">
        <h1>Page not found</h1>
        <p className="muted">That page does not exist, or your login cannot open it.</p>
        <p>
          <Link className="btn" href="/office">
            Open the office
          </Link>
        </p>
      </div>
    </main>
  );
}
