-- BISIKLET / SUPABASE ILK KURULUM
-- Bu dosyayi Supabase Dashboard > SQL Editor > New query alanina yapistirip Run ile calistir.
-- Tarayiciya yalnizca sb_publishable_ anahtari konur. sb_secret_ / service_role ASLA kullanilmaz.

create extension if not exists pgcrypto;

-- 1) Kullanici profilleri (grup suruslerinde gorunen takma ad icin temel)
create table if not exists public.user_profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default 'Bisikletli',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint user_profiles_display_name_len check (char_length(display_name) between 1 and 40)
);

alter table public.user_profiles enable row level security;
grant select, insert, update on public.user_profiles to authenticated;
drop policy if exists "profile_read_authenticated" on public.user_profiles;
create policy "profile_read_authenticated" on public.user_profiles
  for select to authenticated using (true);
drop policy if exists "profile_insert_self" on public.user_profiles;
create policy "profile_insert_self" on public.user_profiles
  for insert to authenticated with check (id = auth.uid());
drop policy if exists "profile_update_self" on public.user_profiles;
create policy "profile_update_self" on public.user_profiles
  for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

create or replace function public.create_bisiklet_profile()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.user_profiles (id, display_name)
  values (
    new.id,
    coalesce(nullif(left(new.raw_user_meta_data->>'display_name', 40), ''), nullif(left(split_part(coalesce(new.email, ''), '@', 1), 40), ''), 'Bisikletli')
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_bisiklet_auth_user_created on auth.users;
create trigger on_bisiklet_auth_user_created
after insert on auth.users
for each row execute procedure public.create_bisiklet_profile();

-- 2) Her kullanicinin tek ozel yedek kaydi.
-- Ev bolgesi koordinati bu JSON'a istemci tarafinda dahil edilmez.
create table if not exists public.user_backups (
  user_id uuid primary key references auth.users(id) on delete cascade,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.user_backups enable row level security;
grant select, insert, update, delete on public.user_backups to authenticated;
drop policy if exists "backup_owner_all" on public.user_backups;
create policy "backup_owner_all" on public.user_backups
  for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

-- 3) Album metadatasi; fotograf dosyalari asagidaki private Storage bucket'indedir.
create table if not exists public.user_photos (
  user_id uuid not null references auth.users(id) on delete cascade,
  id text not null,
  object_path text,
  place text not null default '',
  note text not null default '',
  created_at_ms bigint not null default 0,
  primary key (user_id, id),
  constraint user_photos_object_path_owner check (object_path is null or object_path like (user_id::text || '/%'))
);

alter table public.user_photos enable row level security;
grant select, insert, update, delete on public.user_photos to authenticated;
drop policy if exists "photos_owner_all" on public.user_photos;
create policy "photos_owner_all" on public.user_photos
  for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('bisiklet-photos', 'bisiklet-photos', false, 10485760, array['image/jpeg'])
on conflict (id) do update set
  name = excluded.name,
  public = false,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "bisiklet_photo_read_own" on storage.objects;
create policy "bisiklet_photo_read_own" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'bisiklet-photos'
    and (storage.foldername(name))[1] = (select auth.uid()::text)
  );

drop policy if exists "bisiklet_photo_insert_own" on storage.objects;
create policy "bisiklet_photo_insert_own" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'bisiklet-photos'
    and (storage.foldername(name))[1] = (select auth.uid()::text)
  );

drop policy if exists "bisiklet_photo_update_own" on storage.objects;
create policy "bisiklet_photo_update_own" on storage.objects
  for update to authenticated
  using (
    bucket_id = 'bisiklet-photos'
    and (storage.foldername(name))[1] = (select auth.uid()::text)
  )
  with check (
    bucket_id = 'bisiklet-photos'
    and (storage.foldername(name))[1] = (select auth.uid()::text)
  );

drop policy if exists "bisiklet_photo_delete_own" on storage.objects;
create policy "bisiklet_photo_delete_own" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'bisiklet-photos'
    and (storage.foldername(name))[1] = (select auth.uid()::text)
  );

-- 4) Grup surusu veri modeli. Bu ilk yama tablo ve RLS temelini kurar;
-- uygulamadaki grup davet/katilma ekrani ayri arayuz yamasinda baglanacaktir.
create table if not exists public.bike_groups (
  id uuid primary key default gen_random_uuid(),
  created_by uuid not null references auth.users(id) on delete cascade,
  name text not null,
  created_at timestamptz not null default now(),
  constraint bike_groups_name_len check (char_length(name) between 2 and 60)
);

create table if not exists public.group_members (
  group_id uuid not null references public.bike_groups(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null default 'member' check (role in ('owner', 'member')),
  joined_at timestamptz not null default now(),
  primary key (group_id, user_id)
);

create or replace function public.is_bisiklet_group_member(group_to_check uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.group_members gm
    where gm.group_id = group_to_check and gm.user_id = auth.uid()
  );
$$;

revoke all on function public.is_bisiklet_group_member(uuid) from public;
grant execute on function public.is_bisiklet_group_member(uuid) to authenticated;

create or replace function public.add_bisiklet_group_owner()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.group_members (group_id, user_id, role)
  values (new.id, new.created_by, 'owner')
  on conflict (group_id, user_id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_bisiklet_group_created on public.bike_groups;
create trigger on_bisiklet_group_created
after insert on public.bike_groups
for each row execute procedure public.add_bisiklet_group_owner();

create table if not exists public.group_locations (
  group_id uuid not null references public.bike_groups(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  latitude double precision not null,
  longitude double precision not null,
  accuracy_m double precision,
  updated_at timestamptz not null default now(),
  primary key (group_id, user_id),
  constraint group_locations_lat_range check (latitude between -90 and 90),
  constraint group_locations_lon_range check (longitude between -180 and 180)
);

alter table public.bike_groups enable row level security;
alter table public.group_members enable row level security;
alter table public.group_locations enable row level security;

grant select, insert, update, delete on public.bike_groups to authenticated;
grant select, insert, delete on public.group_members to authenticated;
grant select, insert, update, delete on public.group_locations to authenticated;

drop policy if exists "bike_groups_read_members" on public.bike_groups;
create policy "bike_groups_read_members" on public.bike_groups
  for select to authenticated using (public.is_bisiklet_group_member(id));
drop policy if exists "bike_groups_create_self" on public.bike_groups;
create policy "bike_groups_create_self" on public.bike_groups
  for insert to authenticated with check (created_by = auth.uid());
drop policy if exists "bike_groups_owner_update" on public.bike_groups;
create policy "bike_groups_owner_update" on public.bike_groups
  for update to authenticated using (created_by = auth.uid()) with check (created_by = auth.uid());
drop policy if exists "bike_groups_owner_delete" on public.bike_groups;
create policy "bike_groups_owner_delete" on public.bike_groups
  for delete to authenticated using (created_by = auth.uid());

drop policy if exists "group_members_read_members" on public.group_members;
create policy "group_members_read_members" on public.group_members
  for select to authenticated using (public.is_bisiklet_group_member(group_id));
drop policy if exists "group_members_owner_add" on public.group_members;
create policy "group_members_owner_add" on public.group_members
  for insert to authenticated with check (
    exists (select 1 from public.bike_groups g where g.id = group_id and g.created_by = auth.uid())
  );
drop policy if exists "group_members_self_leave_or_owner_remove" on public.group_members;
create policy "group_members_self_leave_or_owner_remove" on public.group_members
  for delete to authenticated using (
    user_id = auth.uid()
    or exists (select 1 from public.bike_groups g where g.id = group_id and g.created_by = auth.uid())
  );

drop policy if exists "group_locations_read_members" on public.group_locations;
create policy "group_locations_read_members" on public.group_locations
  for select to authenticated using (public.is_bisiklet_group_member(group_id));
drop policy if exists "group_locations_insert_own" on public.group_locations;
create policy "group_locations_insert_own" on public.group_locations
  for insert to authenticated with check (user_id = auth.uid() and public.is_bisiklet_group_member(group_id));
drop policy if exists "group_locations_update_own" on public.group_locations;
create policy "group_locations_update_own" on public.group_locations
  for update to authenticated using (user_id = auth.uid() and public.is_bisiklet_group_member(group_id))
  with check (user_id = auth.uid() and public.is_bisiklet_group_member(group_id));
drop policy if exists "group_locations_delete_own" on public.group_locations;
create policy "group_locations_delete_own" on public.group_locations
  for delete to authenticated using (user_id = auth.uid() or exists (
    select 1 from public.bike_groups g where g.id = group_id and g.created_by = auth.uid()
  ));

-- 5) Tehlike / yol bildirimi temeli. Koordinatlar topluluk bildirimi olarak kullanilir;
-- ev bolgesi noktalarini istemciden gondermemek uygulamanin sorumlulugundadir.
create table if not exists public.community_reports (
  id uuid primary key default gen_random_uuid(),
  created_by uuid not null references auth.users(id) on delete cascade,
  report_type text not null check (report_type in ('pothole', 'blocked', 'danger', 'bad_surface', 'closed_path', 'crossing')),
  latitude double precision not null,
  longitude double precision not null,
  description text not null default '',
  status text not null default 'open' check (status in ('open', 'confirmed', 'resolved')),
  created_at timestamptz not null default now(),
  constraint community_reports_lat_range check (latitude between -90 and 90),
  constraint community_reports_lon_range check (longitude between -180 and 180),
  constraint community_reports_description_len check (char_length(description) <= 300)
);

alter table public.community_reports enable row level security;
grant select, insert, update, delete on public.community_reports to authenticated;
drop policy if exists "community_reports_read_open" on public.community_reports;
create policy "community_reports_read_open" on public.community_reports
  for select to authenticated using (status <> 'resolved' or created_by = auth.uid());
drop policy if exists "community_reports_insert_self" on public.community_reports;
create policy "community_reports_insert_self" on public.community_reports
  for insert to authenticated with check (created_by = auth.uid());
drop policy if exists "community_reports_update_self" on public.community_reports;
create policy "community_reports_update_self" on public.community_reports
  for update to authenticated using (created_by = auth.uid()) with check (created_by = auth.uid());
drop policy if exists "community_reports_delete_self" on public.community_reports;
create policy "community_reports_delete_self" on public.community_reports
  for delete to authenticated using (created_by = auth.uid());

-- Realtime: grup konumlari ve uyelik degisikliklerini dinlemek icin hazir.
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'group_locations') then
      alter publication supabase_realtime add table public.group_locations;
    end if;
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'group_members') then
      alter publication supabase_realtime add table public.group_members;
    end if;
  end if;
end $$;

-- Kontrol: RLS acik mi?
select schemaname, tablename, rowsecurity
from pg_tables
where schemaname = 'public'
  and tablename in ('user_profiles', 'user_backups', 'user_photos', 'bike_groups', 'group_members', 'group_locations', 'community_reports')
order by tablename;

-- ============================================================
-- EK: ARKADASLIK KODU VE ISTEKLERI
-- ============================================================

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
