/**
 * Detects Postgres / PostgREST errors raised when a newer migration's RPC
 * has not yet been deployed to the target Supabase database.
 * Never swallows permissions (42501), validation, or network failures.
 */
export function isMissingRpcError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err ?? "");
  return (
    msg.includes("Could not find the function") ||
    msg.includes("does not exist") ||
    msg.includes("PGRST202") ||
    msg.includes("42883")
  );
}
