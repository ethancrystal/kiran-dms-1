-- 2026-12-14: fix evaluate_order's discount-approval maker match for office orders.
-- Migration 20261104090000 matched the approval maker to o.created_by (correct for office-created
-- orders, whose rep_id is null). 20261212010000 changed it to o.rep_id, so an office-created
-- order's discount approval (maker = the office user) no longer matched and the order stayed
-- draft with hold_discount='pending'. Match the maker to either the assigned rep or the creator.
create or replace function app.evaluate_order(p_order_id uuid)
returns public.sales_order
language plpgsql
security definer
set search_path = ''
as $$
declare
  o public.sales_order;
  c record;
  v_exp bigint;
  v_hc text;
  v_hd text;
  a control.approval_request;
  s public.salon;
  v_del integer;
begin
  select * into o from public.sales_order where id = p_order_id for update;
  if o.id is null then raise exception using errcode = '22023', message = 'unknown order'; end if;
  if o.status <> 'draft' then return o; end if;
  perform 1 from public.salon where id = o.salon_id for update;
  c := app.credit_of(o.salon_id);
  v_exp := app.salon_exposure(o.salon_id);
  v_hc := case when o.plan = 'CASH' then null
               when c.blocked then 'blocked'
               when o.plan > c.plan_eligibility then 'plan_not_allowed'
               when v_exp + o.total_paisa > c.credit_limit_paisa then 'over_limit' end;
  if o.discount_paisa > 0 and not o.discount_by_owner then
    select * into a from control.approval_request where id = o.discount_approval_id;
    v_hd := case when a.status = 'approved' and a.kind = 'discount' and a.subject_type = 'sales_order'
                      and a.subject_id = o.id
                      and (a.maker_id = o.rep_id or a.maker_id = o.created_by)
                      and (a.payload ->> 'total_paisa')::bigint = o.total_paisa then null
                 when a.status = 'pending' then 'pending'
                 else 'rejected' end;
  end if;
  update public.sales_order
     set hold_credit = v_hc, hold_discount = v_hd,
         credit_snapshot = jsonb_build_object('plan_eligibility', c.plan_eligibility,
           'credit_limit_paisa', c.credit_limit_paisa, 'blocked', c.blocked,
           'exposure_paisa', v_exp, 'checked_at', now())
   where id = o.id returning * into o;
  if o.hold_discount is null and (o.hold_credit is null or o.credit_override_by is not null) then
    update public.sales_order set status = 'confirmed', confirmed_at = now()
     where id = o.id returning * into o;
    if o.status = 'confirmed' then
      select * into s from public.salon where id = o.salon_id;
      if s.stage in ('prospect', 'visited', 'trial', 'parked', 'dormant', 'at_risk') then
        select count(*) into v_del from public.sales_order x
        where x.salon_id = o.salon_id and x.status in ('delivered', 'closed');
        perform app.move_stage(o.salon_id,
          case when s.stage = 'at_risk' and v_del >= 3 then 'active_regular' else 'active_new' end::public.salon_stage,
          'order', 'order confirmed');
      end if;
    end if;
  end if;
  return o;
end
$$;