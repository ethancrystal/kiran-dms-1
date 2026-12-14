export type SearchableCatalogueItem = {
  product_name: string;
  brand_label: string;
  group_name: string;
  line_name?: string | null;
  code: string;
  variant: string;
  size_value: number | null;
  unit: string;
};

export function searchCatalogue<T extends SearchableCatalogueItem>(items: T[], query: string): T[] {
  const terms = query.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
  if (terms.length === 0) return items;

  return items.filter((item) => {
    const text = [item.product_name, item.brand_label, item.group_name, item.line_name ?? "", item.code, item.variant, item.size_value, item.unit]
      .filter((value) => value !== null && value !== undefined)
      .join(" ")
      .toLocaleLowerCase();
    return terms.every((term) => text.includes(term));
  });
}