import withSerwistInit from "@serwist/next";
import type { NextConfig } from "next";

// Security headers (doc 06 §7). CSP is tightened per route once the app has real assets.
// Loopback http is allowed only for the local Supabase port 54321, for images and
// fetches; the hosted project is https and no other loopback port is allowed.
// X-Frame-Options and the CSP framing lock stay on in every build (H-16: no dev exemption).
const securityHeaders = [
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "same-origin" },
  { key: "Permissions-Policy", value: "camera=(self), geolocation=(self), microphone=()" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
  {
    key: "Content-Security-Policy",
    value:
      "default-src 'self'; script-src 'self' 'unsafe-inline' 'unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https: http://127.0.0.1:54321 http://localhost:54321; font-src 'self' data:; connect-src 'self' https: wss: http://127.0.0.1:54321 http://localhost:54321; frame-ancestors 'none'; base-uri 'self'; form-action 'self'",
  },
];

const withSerwist = withSerwistInit({
  swSrc: "app/sw.ts",
  swDest: "public/sw.js",
  disable: process.env.NODE_ENV === "development",
  reloadOnOnline: false,
  globPublicPatterns: ["icon.svg", "icons/*.png"],
});

const config: NextConfig = {
  poweredByHeader: false,
  // Self-contained server for the Docker image (Dockerfile runs apps/web/server.js). Ported from kiran-railway.
  output: "standalone",
  // Webpack must not bundle pdfkit. Its AFM loader then passes a URL into Node's path API and the invoice PDF route fails page-data collection.
  serverExternalPackages: ["pdfkit"],
  transpilePackages: ["@kiran/shared"],
  // Agent instructions live only in the repo-root AGENTS.md / CLAUDE.md (ACTIVITY.md P0-09);
  // stop `next dev` from writing its own apps/web/AGENTS.md (L-0035 Q4).
  agentRules: false,
  experimental: {
    agentUpgrade: "security",
  },
  reactStrictMode: true,
  turbopack: {},
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default withSerwist(config);
