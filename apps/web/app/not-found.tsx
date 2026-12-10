import Link from "next/link";
import { SurfaceHeader } from "@/components/surface-header";

export default function NotFound() {
  return (
    <>
      <SurfaceHeader />
      <main>
        <div className="card">
          <h1>Page not found</h1>
          <p className="muted">That page does not exist, or your login cannot open it.</p>
          <p>
            <Link className="btn" href="/app">
              Open Today
            </Link>
          </p>
        </div>
      </main>
    </>
  );
}
