create table public.docs (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  key text not null check (length(key) between 1 and 200),
  data jsonb not null default '{}'::jsonb check (jsonb_typeof(data) = 'object' and octet_length(data::text) < 2000000),
  updated_at timestamptz not null default clock_timestamp(),
  primary key (user_id, key)
);
create index docs_user_updated on public.docs (user_id, updated_at);
alter table public.docs enable row level security;
create policy "own docs select" on public.docs for select to authenticated using ((select auth.uid()) = user_id);
create policy "own docs insert" on public.docs for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "own docs update" on public.docs for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
revoke all on public.docs from anon, authenticated;
grant select, insert, update on public.docs to authenticated;

create function public.deep_merge(a jsonb, b jsonb) returns jsonb
language plpgsql immutable set search_path = '' as $$
declare k text; v jsonb; r jsonb := a;
begin
  if jsonb_typeof(a) is distinct from 'object' or jsonb_typeof(b) is distinct from 'object' then return b; end if;
  for k, v in select * from jsonb_each(b) loop
    r := jsonb_set(r, array[k], case when jsonb_typeof(v) = 'object' and r ? k then public.deep_merge(r -> k, v) else v end, true);
  end loop;
  return r;
end $$;

create function public.merge_doc(doc_key text, patch jsonb) returns void
language sql security invoker set search_path = '' as $$
  insert into public.docs as d (user_id, key, data) values ((select auth.uid()), doc_key, patch)
  on conflict (user_id, key) do update set data = public.deep_merge(d.data, excluded.data), updated_at = clock_timestamp();
$$;
revoke execute on function public.deep_merge(jsonb, jsonb), public.merge_doc(text, jsonb) from public, anon;
grant execute on function public.deep_merge(jsonb, jsonb), public.merge_doc(text, jsonb) to authenticated;

-- ใช้คนเดียว: เมื่อมีบัญชีที่ยืนยันอีเมลแล้ว จะไม่รับบัญชีเพิ่ม
create schema private;
create function private.single_owner() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (tg_op = 'INSERT' or (new.email_confirmed_at is not null and old.email_confirmed_at is null))
     and exists (select 1 from auth.users u where u.id <> new.id and u.email_confirmed_at is not null) then
    raise exception 'signup_closed';
  end if;
  return new;
end $$;
revoke execute on function private.single_owner() from public, anon, authenticated;
create trigger piangaom_single_owner before insert or update of email_confirmed_at on auth.users
  for each row execute function private.single_owner();
