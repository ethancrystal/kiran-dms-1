import { defaultCache } from "@serwist/next/worker";
import { NetworkOnly, type PrecacheEntry, Serwist } from "serwist";

declare const self: {
  __SW_MANIFEST: Array<PrecacheEntry | string> | undefined;
};

const serwist = new Serwist({
  precacheEntries: self.__SW_MANIFEST,
  skipWaiting: true,
  clientsClaim: true,
  navigationPreload: true,
  runtimeCaching: [
    // Never cache auth endpoints, RPC calls, or API routes in the service worker;
    // the encrypted IndexedDB outbox handles offline capture explicitly.
    {
      matcher: ({ url }) => url.pathname.startsWith("/api/") || url.hostname.endsWith(".supabase.co"),
      handler: new NetworkOnly(),
    },
    ...defaultCache,
  ],
  fallbacks: {
    entries: [
      {
        url: "/offline",
        matcher: ({ request }) => request.destination === "document",
      },
    ],
  },
});

serwist.addEventListeners();
