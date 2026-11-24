import { toPaisa } from "./money";

/**
 * Field-level validation behind the shared error summary (audit F9). Pure so it can be tested in
 * Node without a browser. The database stays the rule: these checks catch a typo before the round
 * trip, and the summary still shows the database's own words when the database refuses.
 */
export type FieldError = { field: string | null; message: string };

export const LINE_QTY_MAX = 10_000; // app.assert_card_lines / app.build_order

export type OrderLine = { key: string; skuId: string; qty: string; price: string };
export type BasketLine = { skuId: string; qty: string; code?: string };

/** A refused write: no field to link, keep the message exactly as the database sent it. */
export const generalError = (message: string): FieldError => ({ field: null, message });

/** Errors on a New Order form, one per bad field, in the order the fields appear. */
export function orderErrors(lines: OrderLine[]): FieldError[] {
  const errors: FieldError[] = [];
  lines.forEach((line, n) => {
    const at = `Line ${n + 1}`;
    if (!line.skuId) errors.push({ field: `sku-${line.key}`, message: `${at}: choose a product, or remove this line.` });
    if (!Number.isInteger(Number(line.qty)) || Number(line.qty) < 1 || Number(line.qty) > LINE_QTY_MAX) {
      errors.push({ field: `qty-${line.key}`, message: `${at}: enter a whole quantity from 1 to ${LINE_QTY_MAX}.` });
    }
    if (line.price.trim() !== "" && toPaisa(line.price) === null) {
      errors.push({
        field: `price-${line.key}`,
        message: `${at}: enter rupees, for example 1500 or 1500.50, or leave it empty.`,
      });
    }
  });
  return errors;
}

/** Errors on a salon's basket; the field ids match the basket quantity inputs. */
export function basketErrors(lines: BasketLine[]): FieldError[] {
  return lines.flatMap((line) =>
    !Number.isInteger(Number(line.qty)) || Number(line.qty) < 1 || Number(line.qty) > LINE_QTY_MAX
      ? [
          {
            field: `basket-${line.skuId}`,
            message: `${line.code ?? line.skuId}: enter a whole quantity from 1 to ${LINE_QTY_MAX}.`,
          },
        ]
      : [],
  );
}
