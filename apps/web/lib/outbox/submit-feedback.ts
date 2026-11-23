"use client";
import { listItems, type SubmitInput, submit } from "@/lib/outbox";

export async function submitWithOutbox(
  input: SubmitInput,
  sentMessage: string,
  queuedMessage = "No signal: saved on this phone and will be sent automatically when connected.",
): Promise<{ status: "sent" | "queued"; message: string }> {
  const outcome = await submit(input);
  if (outcome === "sent") return { status: "sent", message: sentMessage };
  if (outcome === "queued") return { status: "queued", message: queuedMessage };
  const items = await listItems();
  const mine = items.find((item) => item.id === input.id);
  throw new Error(mine?.error ?? "The server refused this action. Check Waiting to send.");
}
