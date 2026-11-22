-- The receipt batch's single-use index was wrong for any batch with more than one line.
--
-- Migration 20261121010000 created a partial unique index on public.stock_movement (source_id)
-- where source_type = 'stock_receipt', while app.office_receive_stock inserts ONE movement per
-- line of the batch, every line carrying the same source_id. A batch with two or more lines
-- therefore hit that index on its second insert; the function's unique_violation handler reported
-- the whole batch as a replay and every line was rolled back. A multi-line receipt could never
-- land: the sheet import's own browser journey found it (CI runs 45017685173 and 45020070574,
-- the two-row template reported as "stock for this file was already received"), and the office
-- goods-in form (slice C1) sends several SKUs in one batch the same way. The single-line cases
-- the migration's own tests cover kept it hidden.
--
-- Forward-only fix: the batch stays single-use per SKU, so a replayed or concurrent call still
-- cannot double-receive (H-08) - the function's exists() guard answers a replayed batch before
-- any insert, and a concurrent call hits the (source_id, sku_id) index and is reported as a
-- replay - while a multi-line batch now lands every line. No table or column changes.
drop index public.stock_movement_one_batch_per_receipt;

create unique index stock_movement_one_batch_per_receipt
  on public.stock_movement (source_id, sku_id) where source_type = 'stock_receipt';
