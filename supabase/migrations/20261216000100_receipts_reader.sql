-- Read-only access to receipts for another application (the owner's accounts).
--
-- A receipts reader is a signed-in user who is NOT a member of the workspace, so row level
-- security hides every table from it. Its only door is public.rental_receipts(), which returns
-- payments, stay dates and property names: no guest names, contact details or notes.
-- Readers are added by the database owner with supabase/receipts-reader.sql.

create table public.receipt_readers (
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (workspace_id, user_id)
);
alter table public.receipt_readers enable row level security;
-- No policies and no grants: clients can neither see nor change who is a reader.
revoke all on table public.receipt_readers from anon, authenticated, public;

create function public.rental_receipts() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_uid uuid := private.current_uid();
begin
  if not exists (select 1 from public.receipt_readers r where r.user_id = v_uid) then
    perform private.fail('NOT_A_MEMBER');
  end if;
  return jsonb_build_object(
    'version', 1,
    'properties', coalesce((
      select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name) order by p.name, p.id)
        from public.properties p
        join public.receipt_readers r on r.workspace_id = p.workspace_id and r.user_id = v_uid), '[]'::jsonb),
    'payments', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', pay.id,
               'property_id', b.property_id,
               'date', pay.payment_date,
               'amount', pay.amount::text,
               'refund', pay.payment_type = 'refund',
               'voided', pay.voided_at is not null,
               'stay_start', b.start_date,
               'stay_end', b.end_date,
               'cancelled', b.status = 'cancelled') order by pay.payment_date, pay.id)
        from public.payments pay
        join public.bookings b on b.id = pay.booking_id
        join public.receipt_readers r on r.workspace_id = pay.workspace_id and r.user_id = v_uid), '[]'::jsonb));
end $$;

revoke execute on function public.rental_receipts() from public, anon, authenticated;
grant execute on function public.rental_receipts() to authenticated;
