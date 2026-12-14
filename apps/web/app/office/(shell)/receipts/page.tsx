import { redirect } from "next/navigation";

// Receipts are displayed alongside invoices under the Invoices & Receipts hub.
export default function OfficeReceiptsIndex() {
  redirect("/office/invoices");
}