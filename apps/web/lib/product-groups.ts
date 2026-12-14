// Who may use the product-group controls on /office/products.
// D-62 / B-41 (MJ, 2026-11-19): a manager may add and change product groups.
// The write is app.office_upsert_product_group, which calls app.assert_office()
// (owner or manager at AAL2). A rep, a salon, and a signed-out visitor see no controls.
export function mayEditProductGroups(role: string | null | undefined): boolean {
  return role === "owner" || role === "manager";
}