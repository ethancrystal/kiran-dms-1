-- Minimal coherent scope (MJ's descope of 2026-11-27), slice M1, part 1: the order status `invoiced`.
--
-- The flow of the minimal scope is draft -> confirmed -> invoiced, with Paid / Partially paid derived on read
-- from payments against the invoice. The delivery states stay in the enum, reachable only through the delivery
-- functions, which the minimal scope does not use.
--
-- An enum value cannot be used in the transaction that adds it, and a migration file is one transaction, so this
-- file only adds the value. Migration 20261127100100 uses it (the transition guard and the invoice-time check).
alter type public.order_status add value if not exists 'invoiced';
