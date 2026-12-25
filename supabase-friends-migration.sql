-- BISIKLET / ARKADASLIK SISTEMI MIGRASYONU
-- Mevcut Supabase projesinde Dashboard > SQL Editor > New query alaninda bir kez calistir.
-- Bu migration kullanici e-postalarini asla aciga cikarmaz. Arkadas bulma 8 karakterli kodla yapilir.

alter table public.user_profiles
  add column if not exists friend_code text;

alter table public.user_profiles
  alter column friend_code set default upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8));

update public.user_profiles
set friend_code = upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8))
where friend_code is null or friend_code = '';

alter table public.user_profiles
  alter column friend_code set not null;

create unique index if not exists user_profiles_friend_code_uidx
  on public.user_profiles (friend_code);

create table if not exists public.friend_requests (
  id uuid primary key default gen_random_uuid(),
  from_user uuid not null references auth.users(id) on delete cascade,
  to_user uuid not null references auth.users(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'accepted', 'declined')),
  created_at timestamptz not null default now(),
  constraint friend_requests_not_self check (from_user <> to_user)
);

create unique index if not exists friend_requests_pair_uidx
  on public.friend_requests (least(from_user, to_user), greatest(from_user, to_user));
create index if not exists friend_requests_to_status_idx
  on public.friend_requests (to_user, status, created_at desc);
create index if not exists friend_requests_from_status_idx
  on public.friend_requests (from_user, status, created_at desc);

alter table public.friend_requests enable row level security;
revoke all on public.friend_requests from anon, public;
grant select, insert, delete on public.friend_requests to authenticated;
grant update(status) on public.friend_requests to authenticated;

drop policy if exists "friend_requests_read_participant" on public.friend_requests;
create policy "friend_requests_read_participant" on public.friend_requests
  for select to authenticated
  using (from_user = auth.uid() or to_user = auth.uid());

drop policy if exists "friend_requests_send_self" on public.friend_requests;
create policy "friend_requests_send_self" on public.friend_requests
  for insert to authenticated
  with check (from_user = auth.uid() and to_user <> auth.uid() and status = 'pending');

drop policy if exists "friend_requests_recipient_respond" on public.friend_requests;
create policy "friend_requests_recipient_respond" on public.friend_requests
  for update to authenticated
  using (to_user = auth.uid() and status = 'pending')
  with check (to_user = auth.uid() and status in ('accepted', 'declined'));

drop policy if exists "friend_requests_participant_delete" on public.friend_requests;
create policy "friend_requests_participant_delete" on public.friend_requests
  for delete to authenticated
  using (from_user = auth.uid() or to_user = auth.uid());

-- Gerekli alanlari authenticated kullanicilar okuyabilir; e-posta, telefon ve konum acilmaz.
-- Var olan profile_read_authenticated politikasi bu davranisi saglar.

select 'friend migration ready' as status,
       (select count(*) from public.user_profiles where friend_code is not null) as profiles_with_codes;
