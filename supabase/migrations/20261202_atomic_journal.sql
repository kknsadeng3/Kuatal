-- KUATAL: posting jurnal atomik dan validasi di sisi database
-- Jalankan sekali setelah schema.sql berhasil dijalankan.

create or replace function public.post_kuatal_journal(
  p_organization_id uuid,
  p_entry_date date,
  p_reference text,
  p_memo text,
  p_lines jsonb
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_entry_id uuid;
  v_line jsonb;
  v_account_id uuid;
  v_debit numeric(18,2);
  v_credit numeric(18,2);
  v_total_debit numeric(18,2) := 0;
  v_total_credit numeric(18,2) := 0;
  v_count integer := 0;
begin
  if auth.uid() is null then
    raise exception 'Login diperlukan';
  end if;

  if not public.has_org_role(p_organization_id, array['owner','admin','staff']) then
    raise exception 'Anda tidak memiliki izin membuat jurnal';
  end if;

  if p_entry_date is null or char_length(trim(coalesce(p_memo,''))) < 2 then
    raise exception 'Tanggal dan keterangan jurnal wajib diisi';
  end if;

  if jsonb_typeof(p_lines) <> 'array' then
    raise exception 'Baris jurnal harus berupa daftar';
  end if;

  for v_line in select value from jsonb_array_elements(p_lines)
  loop
    v_account_id := (v_line->>'account_id')::uuid;
    v_debit := coalesce((v_line->>'debit')::numeric, 0);
    v_credit := coalesce((v_line->>'credit')::numeric, 0);

    if v_debit < 0 or v_credit < 0 or
       not ((v_debit > 0 and v_credit = 0) or (v_credit > 0 and v_debit = 0)) then
      raise exception 'Setiap baris harus berisi debit atau kredit positif, bukan keduanya';
    end if;

    if not exists (
      select 1 from public.accounts a
      where a.id = v_account_id
        and a.organization_id = p_organization_id
        and a.is_active = true
    ) then
      raise exception 'Akun tidak valid atau bukan milik organisasi ini';
    end if;

    v_total_debit := v_total_debit + v_debit;
    v_total_credit := v_total_credit + v_credit;
    v_count := v_count + 1;
  end loop;

  if v_count < 2 or v_total_debit <= 0 or v_total_debit <> v_total_credit then
    raise exception 'Jurnal tidak seimbang. Total debit harus sama dengan kredit dan minimal dua baris';
  end if;

  insert into public.journal_entries(
    organization_id, entry_date, reference, memo, created_by
  ) values (
    p_organization_id, p_entry_date, nullif(trim(coalesce(p_reference,'')), ''),
    trim(p_memo), auth.uid()
  ) returning id into v_entry_id;

  insert into public.journal_lines(journal_entry_id, account_id, debit, credit)
  select
    v_entry_id,
    (item->>'account_id')::uuid,
    coalesce((item->>'debit')::numeric, 0),
    coalesce((item->>'credit')::numeric, 0)
  from jsonb_array_elements(p_lines) as x(item);

  return v_entry_id;
end;
$$;

revoke all on function public.post_kuatal_journal(uuid,date,text,text,jsonb) from public;
grant execute on function public.post_kuatal_journal(uuid,date,text,text,jsonb) to authenticated;

-- Batasi pemanggilan fungsi SECURITY DEFINER hanya untuk pengguna login.
revoke execute on function public.create_kuatal_organization(text) from public, anon;
grant execute on function public.create_kuatal_organization(text) to authenticated;

revoke execute on function public.is_org_member(uuid) from public, anon;
grant execute on function public.is_org_member(uuid) to authenticated;

revoke execute on function public.has_org_role(uuid,text[]) from public, anon;
grant execute on function public.has_org_role(uuid,text[]) to authenticated;

revoke execute on function public.post_kuatal_journal(uuid,date,text,text,jsonb) from public, anon;
grant execute on function public.post_kuatal_journal(uuid,date,text,text,jsonb) to authenticated;
