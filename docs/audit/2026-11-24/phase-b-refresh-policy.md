# Phase B refresh policy

Scope: audit F9/F10, item 10 of `frontend-ux-audit.md`. Data ownership, not habit, decides what a
mutation calls after a successful write.

## Client-owned lists — reload locally

Almost every list in this app is fetched on mount with `db()/rows()/rpc()` inside a client component.
After a write, the page calls its own `load()`; that is the revalidation that matters. Examples:
the Devices page (`act()` → `rpc()` → `load()`), Orders, Stock, Approvals and the salon portal.
`router.refresh()` does not re-run those fetches, so adding it alone would show stale rows.

## Server-owned lists — `router.refresh()`

The only server-rendered list is the office home (`app/office/(shell)/page.tsx`, `force-dynamic`),
which reads the overview counts and rows from the database on the server. It has no inline mutation:
the user leaves it to act on a row and comes back, and the App Router re-renders it on navigation.
No refresh call is needed there today. Call `router.refresh()` when a mutation and a server-owned
read can be on screen together.

## Session changes — both

Sign-in, sign-up and MFA change what the server layouts and `proxy.ts` see. On those paths the page
now calls `notify(..., { persist: true })`, `router.replace(...)`, then `router.refresh()` so the new
session is reflected on the destination before its first paint. The notice is already mounted in the
root layout, so it survives the client navigation; `persist` also covers a full document load.

## Rule of thumb

1. Write succeeded → show one notice (`notify` or inline `<Notice>`), never a silent redirect.
2. List fetched by the page → await `load()`.
3. Data owned by a server component, or a session/role change → `router.refresh()` as well.
4. Keep the database's refusal wording; do not rewrite it in the client.
