-- KUATAL: buku kas organisasi dengan persetujuan dan audit trail.
-- Jalankan setelah schema.sql dan atomic_journal.sql.
create extension if not exists pgcrypto;
create table if not exists public.cash_transactions (
 id uuid primary key default gen_random_uuid(),
 organization_id uuid not null references public.organizations(id) on delete cascade,
 transaction_date date not null,
 type text not null check(type in ('income','expense')),
 amount numeric(18,2) not null check(amount>0),
 category text not null check(char_length(category) between 2 and 80),
 description text not null check(char_length(description) between 2 and 250),
 proof_path text,
 status text not null default 'pending' check(status in ('pending','approved','rejected')),
 created_by uuid not null references auth.users(id),
 reviewed_by uuid references auth.users(id),
 reviewed_at timestamptz,
 review_note text,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create index if not exists cash_tx_org_date_idx on public.cash_transactions(organization_id,transaction_date desc);
create index if not exists cash_tx_org_status_idx on public.cash_transactions(organization_id,status);
create table if not exists public.audit_logs (
 id uuid primary key default gen_random_uuid(),
 organization_id uuid not null references public.organizations(id) on delete cascade,
 transaction_id uuid references public.cash_transactions(id) on delete set null,
 actor_id uuid references auth.users(id) on delete set null,
 actor_email text,
 action text not null,
 action_label text not null,
 details text,
 created_at timestamptz not null default now()
);
create index if not exists audit_logs_org_date_idx on public.audit_logs(organization_id,created_at desc);
alter table public.cash_transactions enable row level security;
alter table public.audit_logs enable row level security;
drop policy if exists "members read cash transactions" on public.cash_transactions;
create policy "members read cash transactions" on public.cash_transactions for select to authenticated using(public.is_org_member(organization_id));
drop policy if exists "staff create cash transactions" on public.cash_transactions;
create policy "staff create cash transactions" on public.cash_transactions for insert to authenticated with check(public.has_org_role(organization_id,array['owner','admin','staff']) and created_by=auth.uid() and status='pending' and reviewed_by is null and reviewed_at is null);
drop policy if exists "admins review cash transactions" on public.cash_transactions;
create policy "admins review cash transactions" on public.cash_transactions for update to authenticated using(public.has_org_role(organization_id,array['owner','admin']) and status='pending') with check(public.has_org_role(organization_id,array['owner','admin']) and status in ('approved','rejected') and reviewed_by=auth.uid() and reviewed_at is not null);
drop policy if exists "creator attach proof" on public.cash_transactions;
create policy "creator attach proof" on public.cash_transactions for update to authenticated using(created_by=auth.uid() and status='pending' and public.has_org_role(organization_id,array['owner','admin','staff'])) with check(created_by=auth.uid() and status='pending' and public.has_org_role(organization_id,array['owner','admin','staff']));
drop policy if exists "members read audit logs" on public.audit_logs;
create policy "members read audit logs" on public.audit_logs for select to authenticated using(public.is_org_member(organization_id));

-- Cegah perubahan isi transaksi setelah dicatat. Perubahan status hanya untuk pemeriksa;
-- pencatat hanya boleh melampirkan bukti pada transaksi miliknya yang masih menunggu.
create or replace function public.guard_cash_transaction_update()
returns trigger language plpgsql security definer set search_path=public
as $$
begin
 if old.organization_id is distinct from new.organization_id
 or old.transaction_date is distinct from new.transaction_date
 or old.type is distinct from new.type
 or old.amount is distinct from new.amount
 or old.category is distinct from new.category
 or old.description is distinct from new.description
 or old.created_by is distinct from new.created_by then
  raise exception 'Rincian transaksi yang sudah dicatat tidak dapat diubah. Buat catatan koreksi melalui prosedur organisasi.';
 end if;
 if old.status is distinct from new.status then
  if not public.has_org_role(old.organization_id,array['owner','admin'])
    or old.status<>'pending' or new.status not in ('approved','rejected')
    or new.reviewed_by is distinct from auth.uid() or new.reviewed_at is null then
   raise exception 'Perubahan status hanya dapat dilakukan pengurus yang berwenang.';
  end if;
 elsif old.proof_path is distinct from new.proof_path then
  if old.created_by is distinct from auth.uid() or old.status<>'pending'
    or not public.has_org_role(old.organization_id,array['owner','admin','staff']) then
   raise exception 'Bukti hanya dapat dilampirkan oleh pencatat saat transaksi menunggu.';
  end if;
 else
  raise exception 'Tidak ada perubahan yang diizinkan.';
 end if;
 new.updated_at:=now();
 return new;
end $$;
drop trigger if exists cash_transaction_guard_trigger on public.cash_transactions;
create trigger cash_transaction_guard_trigger before update on public.cash_transactions for each row execute function public.guard_cash_transaction_update();

create or replace function public.log_cash_transaction_change()
returns trigger language plpgsql security definer set search_path=public
as $$
declare v_action text; v_label text; v_details text;
begin
 if tg_op='INSERT' then
  v_action:='created';v_label:='Transaksi dicatat';v_details:=new.type||' · '||new.category||' · Rp'||new.amount::text||' · '||new.description;
  insert into public.audit_logs(organization_id,transaction_id,actor_id,actor_email,action,action_label,details) values(new.organization_id,new.id,auth.uid(),auth.jwt()->>'email',v_action,v_label,v_details);
  return new;
 elsif tg_op='UPDATE' then
  if old.status is distinct from new.status then
   v_action:=new.status;v_label:=case when new.status='approved' then 'Transaksi disetujui' else 'Transaksi ditolak' end;
   v_details:=new.type||' · Rp'||new.amount::text||' · '||new.description||case when coalesce(new.review_note,'')<>'' then ' · Catatan: '||new.review_note else '' end;
   insert into public.audit_logs(organization_id,transaction_id,actor_id,actor_email,action,action_label,details) values(new.organization_id,new.id,auth.uid(),auth.jwt()->>'email',v_action,v_label,v_details);
  elsif old.proof_path is distinct from new.proof_path then
   insert into public.audit_logs(organization_id,transaction_id,actor_id,actor_email,action,action_label,details) values(new.organization_id,new.id,auth.uid(),auth.jwt()->>'email','proof_added','Bukti transaksi ditambahkan','Bukti transaksi dilampirkan');
  end if;
  return new;
 end if;
 return new;
end $$;
drop trigger if exists cash_transaction_audit_trigger on public.cash_transactions;
create trigger cash_transaction_audit_trigger after insert or update on public.cash_transactions for each row execute function public.log_cash_transaction_change();

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('transaction-proofs','transaction-proofs',false,5242880,array['image/jpeg','image/png','application/pdf'])
on conflict(id) do update set public=false,file_size_limit=5242880,allowed_mime_types=array['image/jpeg','image/png','application/pdf'];
drop policy if exists "org members upload transaction proofs" on storage.objects;
create policy "org members upload transaction proofs" on storage.objects for insert to authenticated with check(bucket_id='transaction-proofs' and public.is_org_member((storage.foldername(name))[1]::uuid));
drop policy if exists "org members read transaction proofs" on storage.objects;
create policy "org members read transaction proofs" on storage.objects for select to authenticated using(bucket_id='transaction-proofs' and public.is_org_member((storage.foldername(name))[1]::uuid));
grant select,insert,update on public.cash_transactions to authenticated;
grant select on public.audit_logs to authenticated;
