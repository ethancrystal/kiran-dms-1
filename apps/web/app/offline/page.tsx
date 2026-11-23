import Link from "next/link";

export default function OfflinePage() {
  return (
    <main>
      <h1>No connection</h1>
      <div className="card">
        <p>This page is not cached on your phone yet. Actions already saved stay in Waiting to send.</p>
        <p className="row">
          <Link className="btn inline" href="/app/outbox">
            Open Waiting to send
          </Link>
          <Link className="btn inline" href="/app">
            Back to Today
          </Link>
        </p>
      </div>
    </main>
  );
}
