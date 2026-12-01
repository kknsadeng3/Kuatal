-- KUATAL | KKN 41 UNPAND
create extension if not exists pgcrypto;

create table if not exists public.organizations (
 id uuid primary key default gen_random_uuid(),
 name text not null check (char_length(name) between 2 and 120),
 created_at timestamptz not null default now()
);
create table if not exists public.organization_members (
 organization_id uuid not null references public.organizations(id) on delete cascade,
 user_id uuid not null references auth.users(id) on delete cascade,
 role text not null default 'staff' check(role in ('owner','admin','staff','viewer')),
 created_at timestamptz not null default now(),
 primary key(organization_id,user_id)
);
create table if not exists public.accounts (
 id uuid primary key default gen_random_uuid(),
 organization_id uuid not null references public.organizations(id) on delete cascade,
 code text not null,
 name text not null,
 type text not null check(type in ('asset','liability','equity','revenue','expense')),
 normal_balance text not null check(normal_balance in ('debit','credit')),
 is_active boolean not null default true,
 created_at timestamptz not null default now(),
 unique(organization_id,code)
);
create table if not exists public.journal_entries (
 id uuid primary key default gen_random_uuid(),
 organization_id uuid not null references public.organizations(id) on delete cascade,
 entry_date date not null,
 reference text,
 memo text not null check(char_length(memo) between 2 and 250),
 created_by uuid not null references auth.users(id),
 created_at timestamptz not null default now()
);
create table if not exists public.journal_lines (
 id uuid primary key default gen_random_uuid(),
 journal_entry_id uuid not null references public.journal_entries(id) on delete cascade,
 account_id uuid not null references public.accounts(id),
 debit numeric(18,2) not null default 0 check(debit>=0),
 credit numeric(18,2) not null default 0 check(credit>=0),
 check ((debit>0 and credit=0) or (credit>0 and debit=0))
);

create index if not exists idx_members_user on public.organization_members(user_id);
create index if not exists idx_entries_org_date on public.journal_entries(organization_id,entry_date);
create index if not exists idx_lines_entry on public.journal_lines(journal_entry_id);

create or replace function public.is_org_member(o uuid)
returns boolean language sql stable security definer set search_path=public
as $$ select exists(select 1 from public.organization_members where organization_id=o and user_id=auth.uid()) $$;

create or replace function public.has_org_role(o uuid, roles text[])
returns boolean language sql stable security definer set search_path=public
as $$ select exists(select 1 from public.organization_members where organization_id=o and user_id=auth.uid() and role=any(roles)) $$;

create or replace function public.create_kuatal_organization(organization_name text)
returns uuid language plpgsql security definer set search_path=public
as $$
declare oid uuid;
begin
 if auth.uid() is null then raise exception 'Login diperlukan'; end if;
 if char_length(trim(organization_name))<2 then raise exception 'Nama organisasi minimal 2 karakter'; end if;
 insert into public.organizations(name) values(trim(organization_name)) returning id into oid;
 insert into public.organization_members(organization_id,user_id,role) values(oid,auth.uid(),'owner');
 insert into public.accounts(organization_id,code,name,type,normal_balance) values
 (oid,'1000','Kas','asset','debit'),(oid,'1100','Bank','asset','debit'),
 (oid,'1200','Piutang','asset','debit'),(oid,'1500','Perlengkapan','asset','debit'),
 (oid,'2000','Utang','liability','credit'),(oid,'3000','Dana / Ekuitas','equity','credit'),
 (oid,'4000','Pendapatan Kegiatan','revenue','credit'),(oid,'5000','Beban Operasional','expense','debit'),
 (oid,'5100','Beban Konsumsi','expense','debit'),(oid,'5200','Beban Transportasi','expense','debit');
 return oid;
end $$;

alter table public.organizations enable row level security;
alter table public.organization_members enable row level security;
alter table public.accounts enable row level security;
alter table public.journal_entries enable row level security;
alter table public.journal_lines enable row level security;

create policy "members read organization" on public.organizations for select to authenticated using(public.is_org_member(id));
create policy "members read members" on public.organization_members for select to authenticated using(public.is_org_member(organization_id));
create policy "members read accounts" on public.accounts for select to authenticated using(public.is_org_member(organization_id));
create policy "admins manage accounts" on public.accounts for all to authenticated using(public.has_org_role(organization_id,array['owner','admin'])) with check(public.has_org_role(organization_id,array['owner','admin']));
create policy "members read entries" on public.journal_entries for select to authenticated using(public.is_org_member(organization_id));
create policy "staff create entries" on public.journal_entries for insert to authenticated with check(public.has_org_role(organization_id,array['owner','admin','staff']) and created_by=auth.uid());
create policy "admins update entries" on public.journal_entries for update to authenticated using(public.has_org_role(organization_id,array['owner','admin'])) with check(public.has_org_role(organization_id,array['owner','admin']));
create policy "admins delete entries" on public.journal_entries for delete to authenticated using(public.has_org_role(organization_id,array['owner','admin']));
create policy "members read lines" on public.journal_lines for select to authenticated using(exists(select 1 from public.journal_entries e where e.id=journal_entry_id and public.is_org_member(e.organization_id)));
create policy "staff create lines" on public.journal_lines for insert to authenticated with check(exists(select 1 from public.journal_entries e join public.accounts a on a.organization_id=e.organization_id where e.id=journal_entry_id and a.id=account_id and public.has_org_role(e.organization_id,array['owner','admin','staff'])));
create policy "admins update lines" on public.journal_lines for update to authenticated using(exists(select 1 from public.journal_entries e where e.id=journal_entry_id and public.has_org_role(e.organization_id,array['owner','admin']))) with check(exists(select 1 from public.journal_entries e where e.id=journal_entry_id and public.has_org_role(e.organization_id,array['owner','admin'])));
create policy "admins delete lines" on public.journal_lines for delete to authenticated using(exists(select 1 from public.journal_entries e where e.id=journal_entry_id and public.has_org_role(e.organization_id,array['owner','admin'])));

grant usage on schema public to authenticated;
grant select,insert,update,delete on public.organizations,public.organization_members,public.accounts,public.journal_entries,public.journal_lines to authenticated;
grant execute on function public.create_kuatal_organization(text) to authenticated;
grant execute on function public.is_org_member(uuid) to authenticated;
grant execute on function public.has_org_role(uuid,text[]) to authenticated;

-- Catatan: pemeriksaan debit=kredit pada versi awal dilakukan di antarmuka.
-- Sebelum penggunaan produksi, pindahkan posting jurnal ke RPC transaksional yang
-- memvalidasi keseimbangan debit/kredit di sisi database.