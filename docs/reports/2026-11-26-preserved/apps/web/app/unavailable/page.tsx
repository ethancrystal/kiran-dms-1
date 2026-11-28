import Link from "next/link";
import { fieldAppHref, officeConsoleHref } from "@/lib/env";

export default async function SurfaceUnavailable({ searchParams }: { searchParams: Promise<{ surface?: string }> }) {
  const { surface } = await searchParams;
  const isField = surface === "field";
  const requestedName = isField ? "Field App" : "Office Console";
  const alternateHref = isField ? officeConsoleHref("/office") : fieldAppHref("/app");
  const alternateLabel = isField ? "Return to Office Console" : "Return to Field App";

  return (
    <main>
      <div className="card">
        <span className="badge">Separate Link Required</span>
        <h1>{requestedName} is not hosted on this link</h1>
        <p className="muted">
          The Field App and Office Console are deployed separately. Open the dedicated {requestedName} URL configured for your
          organization.
        </p>
        <div className="row">
          <Link className="btn inline" href={alternateHref}>
            {alternateLabel}
          </Link>
          <Link className="btn inline secondary" href="/">
            Home
          </Link>
        </div>
      </div>
    </main>
  );
}
