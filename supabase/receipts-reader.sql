-- Gives one existing user read-only access to receipts (see the receipts_reader migration).
-- Run in the Supabase SQL editor after creating the user in Authentication > Users.
-- The user must NOT be a family member: members already see everything.
--
-- Edit the e-mail below before running. To take the access away again:
--   delete from public.receipt_readers where user_id = (select id from auth.users where email = '...');

do $$
declare
  v_email text := 'CHANGE-ME@example.com';
  v_user uuid;
begin
  select id into v_user from auth.users where lower(email) = lower(v_email) and email_confirmed_at is not null;
  if v_user is null then
    raise exception 'No confirmed user with e-mail % exists. Create it first (Authentication > Users).', v_email;
  end if;
  if exists (select 1 from public.workspace_members where user_id = v_user) then
    raise exception '% is a family member. Use a separate user that has no other access.', v_email;
  end if;
  if (select count(*) from public.workspaces) <> 1 then
    raise exception 'Expected exactly one workspace. Nothing was changed.';
  end if;
  insert into public.receipt_readers (workspace_id, user_id) select id, v_user from public.workspaces on conflict do nothing;
  raise notice '% can now read receipts, and nothing else.', v_email;
end $$;
