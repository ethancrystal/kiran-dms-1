import { redirect } from "next/navigation";

// /rep is the short URL for the field rep's PWA; the app itself lives at /app.
export default function RepPage() {
  redirect("/app");
}