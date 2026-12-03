/**
 * Validates and normalizes relative redirect paths to prevent open redirect vulnerabilities.
 * Ensures that the path strictly starts with '/' and does not allow protocol-relative
 * ('//') or backslash ('/\', '/\\') escapes to external domains.
 */
export function safeRelativePath(path: string | null | undefined, fallback = "/change-password"): string {
  if (!path || typeof path !== "string") return fallback;
  const trimmed = path.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//") || trimmed.startsWith("/\\") || trimmed.includes("\\")) {
    return fallback;
  }
  try {
    const dummyOrigin = "http://localhost";
    const parsed = new URL(trimmed, dummyOrigin);
    if (parsed.origin !== dummyOrigin) {
      return fallback;
    }
    return `${parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch {
    return fallback;
  }
}
