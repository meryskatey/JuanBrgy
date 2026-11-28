-- =====================================================================
-- JuanBrgy | Supabase schema
-- Idikit kini sa Supabase: SQL Editor > New query > Run
-- Pwede i-run balik; dili madoble ang seed data.
-- =====================================================================

-- ---------- PROFILES ----------
create table if not exists public.profiles (
  id          uuid primary key references auth.users(id) on delete cascade,
  role        text not null default 'resident' check (role in ('resident','admin')),
  full_name   text not null default '',
  email       text,
  phone       text,
  address     text,
  created_at  timestamptz not null default now()
);

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin');
$$;

-- Auto-create profile inig register
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, full_name, email, phone, address)
  values (new.id,
          coalesce(new.raw_user_meta_data->>'full_name',''),
          new.email,
          new.raw_user_meta_data->>'phone',
          new.raw_user_meta_data->>'address')
  on conflict (id) do nothing;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- Dili makausab sa resident ang iyang role
create or replace function public.guard_profile_role() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.role is distinct from old.role and auth.uid() is not null and not public.is_admin() then
    raise exception 'Dili ka puwede mag-usab sa role';
  end if;
  return new;
end $$;
drop trigger if exists trg_guard_profile_role on public.profiles;
create trigger trg_guard_profile_role before update on public.profiles
  for each row execute function public.guard_profile_role();

-- ---------- CONTENT TABLES ----------
create table if not exists public.announcements (
  id          uuid primary key default gen_random_uuid(),
  title       text not null,
  body        text not null,
  type        text not null default 'General' check (type in ('General','Health','Event','Urgent')),
  author      text not null default 'Barangay Staff',
  created_at  timestamptz not null default now()
);

create table if not exists public.medicines (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  use_for     text not null,
  stock       int  not null default 0 check (stock >= 0),
  schedule    text not null default ''
);

create table if not exists public.requirements (
  id          text primary key,
  name        text not null,
  fee         text not null,
  processing  text not null,
  items       text[] not null default '{}'
);

create table if not exists public.inquiries (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid default auth.uid() references public.profiles(id) on delete set null,
  question    text not null,
  status      text not null default 'Open' check (status in ('Open','Answered')),
  created_at  timestamptz not null default now()
);

-- ---------- REQUESTS ----------
create sequence if not exists public.request_seq;

create table if not exists public.requests (
  id          uuid primary key default gen_random_uuid(),
  ref         text unique not null default gen_random_uuid()::text,  -- gi-ilis sa trigger sa tinuod nga BRGY-YYYY-00001
  user_id     uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  holder      text not null default '',
  type        text not null,
  purpose     text not null,
  req_date    date not null,
  slot        text not null,
  status      text not null default 'Pending' check (status in ('Pending','Approved','Ready for Pickup','Released','Rejected')),
  remarks     text not null default '',
  block_index int,
  created_at  timestamptz not null default now()
);

-- Capacity (3 kada slot), Mon-Fri ra, dili sa milabay nga adlaw
create or replace function public.before_request_insert() returns trigger
language plpgsql security definer set search_path = public as $$
declare taken int;
begin
  if auth.uid() is not null then new.user_id := auth.uid(); end if;
  new.holder := coalesce((select full_name from public.profiles where id = new.user_id), '');
  new.status := 'Pending'; new.remarks := ''; new.block_index := null;
  if extract(isodow from new.req_date) not between 1 and 5 then
    raise exception 'Sirado ang opisina niini nga adlaw (Mon-Fri ra)';
  end if;
  if new.req_date < (now() at time zone 'Asia/Manila')::date then
    raise exception 'Dili puwede ang milabay nga petsa';
  end if;
  perform pg_advisory_xact_lock(hashtext(new.req_date::text || new.slot));
  select count(*) into taken from public.requests
   where req_date = new.req_date and slot = new.slot and status <> 'Rejected';
  if taken >= 3 then raise exception 'Napuno na kana nga slot'; end if;
  new.ref := 'BRGY-' || to_char(now() at time zone 'Asia/Manila','YYYY') || '-' || lpad(nextval('public.request_seq')::text, 5, '0');
  return new;
end $$;
drop trigger if exists trg_request_insert on public.requests;
create trigger trg_request_insert before insert on public.requests
  for each row execute function public.before_request_insert();

-- Dili makabalik gikan sa Released, ug "Released" kinahanglan moagi sa release_request()
create or replace function public.before_request_update() returns trigger
language plpgsql as $$
begin
  if old.status = 'Released' and (new.status <> 'Released' or new.block_index is distinct from old.block_index) then
    raise exception 'Released na kini nga request ug dili na makausab';
  end if;
  if new.status = 'Released' and old.status <> 'Released' and new.block_index is null then
    raise exception 'Gamita ang release_request() para ma-release';
  end if;
  return new;
end $$;
drop trigger if exists trg_request_update on public.requests;
create trigger trg_request_update before update on public.requests
  for each row execute function public.before_request_update();

-- Ilang ka tawo na sa matag slot (para makita sa resident ang "left")
create or replace function public.slot_counts(d date)
returns table (slot text, taken int)
language sql stable security definer set search_path = public as $$
  select r.slot, count(*)::int from public.requests r
   where r.req_date = d and r.status <> 'Rejected' group by r.slot;
$$;

-- ---------- BLOCKCHAIN (hash chain, append-only) ----------
create table if not exists public.chain (
  idx         int primary key,
  ts          text not null,
  data        text not null,       -- exact JSON text (gi-hash)
  prev_hash   text not null,
  hash        text not null,
  ref         text unique,
  created_at  timestamptz not null default now()
);

create or replace function public.chain_hash(i int, t text, d text, p text) returns text
language sql immutable as $$
  select encode(sha256(convert_to(i::text || '|' || t || '|' || d || '|' || p, 'UTF8')), 'hex');
$$;

create or replace function public.before_chain_insert() returns trigger
language plpgsql as $$
declare last_row public.chain%rowtype;
begin
  perform pg_advisory_xact_lock(777001);
  select * into last_row from public.chain order by idx desc limit 1;
  if not found then
    new.idx := 0; new.prev_hash := repeat('0', 64);
  else
    new.idx := last_row.idx + 1; new.prev_hash := last_row.hash;
  end if;
  new.ts := to_char(clock_timestamp() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
  new.hash := public.chain_hash(new.idx, new.ts, new.data, new.prev_hash);
  return new;
end $$;
drop trigger if exists trg_chain_insert on public.chain;
create trigger trg_chain_insert before insert on public.chain
  for each row execute function public.before_chain_insert();

create or replace function public.chain_immutable() returns trigger
language plpgsql as $$
begin raise exception 'Ang blockchain record dili na mausab o mabura'; end $$;
drop trigger if exists trg_chain_no_update on public.chain;
create trigger trg_chain_no_update before update or delete on public.chain
  for each row execute function public.chain_immutable();
drop trigger if exists trg_chain_no_truncate on public.chain;
create trigger trg_chain_no_truncate before truncate on public.chain
  for each statement execute function public.chain_immutable();

-- Genesis block
insert into public.chain (idx, ts, data, prev_hash, hash)
select 0, '', '{"note":"JuanBrgy Genesis Block"}', '', ''
where not exists (select 1 from public.chain);

-- I-release ang certificate + isulat sa blockchain (staff ra)
create or replace function public.release_request(p_id uuid, p_remarks text default '')
returns public.chain
language plpgsql security definer set search_path = public as $$
declare r public.requests%rowtype; masked text; blk public.chain%rowtype;
begin
  if not public.is_admin() then raise exception 'Staff ra ang puwede mag-release'; end if;
  select * into r from public.requests where id = p_id for update;
  if not found then raise exception 'Walay request'; end if;
  if r.status = 'Released' then raise exception 'Na-release na kini'; end if;
  select string_agg(left(w,1) || repeat('*', greatest(length(w)-1,1)), ' ')
    into masked from unnest(string_to_array(trim(r.holder), ' ')) as w where w <> '';
  insert into public.chain (data, ref)
  values (json_build_object('ref', r.ref, 'type', r.type, 'holder', coalesce(masked,'***'),
          'releasedAt', to_char(clock_timestamp() at time zone 'utc','YYYY-MM-DD"T"HH24:MI:SS"Z"'))::text, r.ref)
  returning * into blk;
  update public.requests set status = 'Released', block_index = blk.idx,
         remarks = coalesce(nullif(p_remarks,''), remarks) where id = p_id;
  return blk;
end $$;

-- ---------- ROW LEVEL SECURITY ----------
alter table public.profiles      enable row level security;
alter table public.announcements enable row level security;
alter table public.medicines     enable row level security;
alter table public.requirements  enable row level security;
alter table public.inquiries     enable row level security;
alter table public.requests      enable row level security;
alter table public.chain         enable row level security;

do $$ declare p record; begin
  for p in select policyname, tablename from pg_policies where schemaname='public' loop
    execute format('drop policy %I on public.%I', p.policyname, p.tablename);
  end loop; end $$;

create policy profiles_select on public.profiles for select to authenticated using (id = auth.uid() or public.is_admin());
create policy profiles_update on public.profiles for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

create policy ann_select on public.announcements for select to authenticated using (true);
create policy ann_write  on public.announcements for all to authenticated using (public.is_admin()) with check (public.is_admin());

create policy med_select on public.medicines for select to authenticated using (true);
create policy med_write  on public.medicines for all to authenticated using (public.is_admin()) with check (public.is_admin());

create policy req_select on public.requirements for select to authenticated using (true);
create policy req_write  on public.requirements for all to authenticated using (public.is_admin()) with check (public.is_admin());

create policy inq_insert on public.inquiries for insert to authenticated with check (user_id = auth.uid());
create policy inq_select on public.inquiries for select to authenticated using (user_id = auth.uid() or public.is_admin());
create policy inq_update on public.inquiries for update to authenticated using (public.is_admin()) with check (public.is_admin());

create policy rq_insert on public.requests for insert to authenticated with check (user_id = auth.uid());
create policy rq_select on public.requests for select to authenticated using (user_id = auth.uid() or public.is_admin());
create policy rq_update on public.requests for update to authenticated using (public.is_admin()) with check (public.is_admin());

create policy chain_select on public.chain for select to authenticated using (true);
-- walay insert/update/delete policy sa chain: sa release_request() ra makasulat

-- ---------- GRANTS ----------
-- Explicit table access (RLS pa rin ang mag-limit kinsa makakita/makausab)
grant usage on schema public to authenticated;
grant select on public.profiles, public.announcements, public.medicines, public.requirements,
                public.inquiries, public.requests, public.chain to authenticated;
grant update on public.profiles to authenticated;
grant insert, update, delete on public.announcements, public.medicines, public.requirements to authenticated;
grant insert, update on public.inquiries, public.requests to authenticated;
-- chain: select ra. Ang pagsulat moagi lang sa release_request().
revoke all on function public.release_request(uuid, text) from public, anon;
grant execute on function public.release_request(uuid, text) to authenticated;
revoke all on function public.slot_counts(date) from public, anon;
grant execute on function public.slot_counts(date) to authenticated;

-- ---------- SEED DATA ----------
insert into public.requirements (id, name, fee, processing, items) values
 ('barangay clearance','Barangay Clearance','PHP 50','1 working day', array['Valid ID (with address)','Cedula / Community Tax Certificate','1 passport-size photo','Purpose of clearance']),
 ('certificate of residency','Certificate of Residency','PHP 30','1 working day', array['Valid ID (with address)','Cedula / Community Tax Certificate','Proof of residency (utility bill, lease, etc.)']),
 ('certificate of indigency','Certificate of Indigency','Free','1–2 working days', array['Valid ID','Letter of purpose (hospital, scholarship, assistance, etc.)','Interview with barangay staff']),
 ('business clearance','Business Clearance','PHP 200','2–3 working days', array['Valid ID of owner','DTI/Mayor''s permit (if any)','Cedula','Sketch of business location'])
on conflict (id) do nothing;

insert into public.medicines (name, use_for, stock, schedule)
select * from (values
 ('Paracetamol 500mg','Fever, headache, body pain',120,'Mon & Wed, 8AM–12NN'),
 ('Amoxicillin 500mg','Bacterial infections (with prescription)',30,'Mon & Wed, 8AM–12NN'),
 ('Cetirizine 10mg','Allergy, itchiness',8,'Mon & Wed, 8AM–12NN'),
 ('Oral Rehydration Salts (ORS)','Diarrhea, dehydration',60,'Mon–Fri, 8AM–4PM'),
 ('Losartan 50mg','High blood pressure (with prescription)',0,'Mon & Wed, 8AM–12NN'),
 ('Ascorbic Acid (Vitamin C)','Vitamin supplement',200,'Mon–Fri, 8AM–4PM')
) as v(name, use_for, stock, schedule)
where not exists (select 1 from public.medicines);

insert into public.announcements (title, body, type, author)
select * from (values
 ('Welcome to JuanBrgy','Pwede na ka mag-request og certificates, mag-schedule og appointment, ug mangutana sa JuanAI online.','General','Barangay Staff'),
 ('Free Medicine Distribution','Available ang mga libreng tambal sa Barangay Health Center matag Lunes ug Miyerkules, 8:00 AM–12:00 PM. Dad-a ang imong valid ID.','Health','Barangay Health Worker'),
 ('Advisory: Heavy Rain Warning','Palihog pag-amping. Kung emergency, kontaka dayon ang Peace & Order sa mga numero sa JuanAI.','Urgent','Barangay Staff')
) as v(title, body, type, author)
where not exists (select 1 from public.announcements);
