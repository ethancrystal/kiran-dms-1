"use client";
import { listItems, type SubmitInput, submit } from "@/lib/outbox";
import { isNetworkFailure } from "@/lib/read-cache";
import { messageOf } from "@/lib/rpc";
import { supabaseBrowser } from "@/lib/supabase/browser";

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

/**
 * Order cards have a meaningful null response when a requested product quantity is unavailable.
 * Preserve that database check online; use the encrypted outbox only for offline/transport failures.
 */
export async function submitCardWithOutbox(
  input: SubmitInput,
  sentMessage: string,
  queuedMessage: string,
): Promise<{ status: "sent" | "queued"; message: string }> {
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    return submitWithOutbox(input, sentMessage, queuedMessage);
  }

  try {
    const { data, error } = await supabaseBrowser().schema("app").rpc(input.fn, input.args);
    if (error) {
      if (isNetworkFailure(error)) return submitWithOutbox(input, sentMessage, queuedMessage);
      throw new Error(messageOf(error));
    }
    if (data === null) {
      throw new Error("One or more requested products are not available in the requested quantity.");
    }
    return { status: "sent", message: sentMessage };
  } catch (error) {
    if (isNetworkFailure(error)) return submitWithOutbox(input, sentMessage, queuedMessage);
    throw error;
  }
}