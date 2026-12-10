-- B-05 / D-63: the manager's beyond-policy credit request goes to the owner's approval queue.
--
-- app.office_raise_limit already lets the owner set any amount (no ceiling), and lets a manager raise
-- only within the configured percentage and monthly count. When a manager asks beyond that, the
-- decision is not to refuse silently: create a credit_override approval for the owner (maker-checker,
-- SEC-11) and leave the limit unchanged until the owner decides. The owner can still act directly
-- with the owner path, at any amount.
--
-- This wrapper is the only new entry point: it applies the ordinary path and, on the maker-checker
-- refusal (SQLSTATE 42501 from app.raise_denied), routes to the owner instead of surfacing the error.

create function app.office_credit_raise(
  p_salon_id uuid,
  p_new_limit_paisa bigint,
  p_reason text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_role public.app_role := app.assert_office();
  v_req control.approval_request;
begin
  perform app.assert_reason(p_reason);
  begin
    perform app.office_raise_limit(p_salon_id, p_new_limit_paisa, p_reason);
    return jsonb_build_object('status', 'applied');
  exception when sqlstate '42501' then
    -- A manager beyond the configured share (or with no share configured): route to the owner.
    -- The owner is the checker, so the maker cannot approve their own request.
    v_req := app.request_approval(
      gen_random_uuid(),
      'credit_override',
      'salon',
      p_salon_id,
      jsonb_build_object('requested_limit_paisa', p_new_limit_paisa, 'reason', p_reason),
      p_reason,
      'owner'
    );
    return jsonb_build_object('status', 'pending_approval', 'request_id', v_req.id);
  end;
end
$$;

revoke all on function app.office_credit_raise(uuid, bigint, text) from public, anon, service_role;
grant execute on function app.office_credit_raise(uuid, bigint, text) to authenticated;