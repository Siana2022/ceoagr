-- Invoicing: drafts, gapless numbering, issued invoices that can never change,
-- rectifying invoices and payments. Each issued invoice gets a chained record
-- (SHA-256 "huella") with the format of the AEAT specification, ready for
-- VERI*FACTU. Nothing is sent to the AEAT.
-- Requires 20261217000200_portal_signatures.sql.

create table public.invoice_settings (
  org_id uuid primary key default public.current_org_id() references public.organizations (id) on delete cascade,
  series text not null default 'F' check (series ~ '^[A-Z0-9]{1,6}$'),
  rectifying_series text not null default 'R' check (rectifying_series ~ '^[A-Z0-9]{1,6}$'),
  due_days int not null default 30 check (due_days between 0 and 365),
  irpf_rate numeric(5, 2) not null default 0 check (irpf_rate between 0 and 50),
  iban text check (length(iban) <= 60),
  footer text check (length(footer) <= 2000),
  updated_at timestamptz not null default now(),
  check (series <> rectifying_series)
);

create table public.invoice_counters (
  org_id uuid not null references public.organizations (id) on delete cascade,
  series text not null,
  year int not null,
  last int not null,
  last_date date not null,
  primary key (org_id, series, year)
);

-- Last link of each company's chain of records. Locked while issuing.
create table public.invoice_chain (
  org_id uuid primary key references public.organizations (id) on delete cascade,
  seq bigint not null default 0,
  last_hash text not null default ''
);

create table public.invoices (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null default public.current_org_id() references public.organizations (id) on delete cascade,
  contact_id uuid not null references public.contacts (id) on delete restrict,
  case_id uuid references public.cases (id) on delete set null,
  quote_id uuid references public.quotes (id) on delete set null,
  kind text not null default 'standard' check (kind in ('standard', 'rectifying')),
  -- AEAT invoice type: F1 ordinary, R1-R4 rectifying.
  aeat_type text not null default 'F1' check (aeat_type in ('F1', 'R1', 'R2', 'R3', 'R4')),
  rectifies_id uuid references public.invoices (id) on delete restrict,
  rectify_reason text check (length(rectify_reason) <= 500),
  status text not null default 'draft' check (status in ('draft', 'issued')),
  series text,
  number text,
  issue_date date,
  operation_date date,
  due_date date,
  notes text check (length(notes) <= 4000),
  -- Legal mention needed when a line has no VAT (exemption, reverse charge...).
  tax_note text check (length(tax_note) <= 500),
  irpf_rate numeric(5, 2) not null default 0 check (irpf_rate between 0 and 50),
  subtotal numeric(12, 2) not null default 0,
  tax_total numeric(12, 2) not null default 0,
  irpf_total numeric(12, 2) not null default 0,
  -- Amount to pay: base + VAT - IRPF.
  total numeric(12, 2) not null default 0,
  -- [{rate, base, tax}]
  tax_breakdown jsonb not null default '[]'::jsonb,
  paid_amount numeric(12, 2) not null default 0,
  payment_status text not null default 'pending' check (payment_status in ('pending', 'partial', 'paid')),
  -- Copies taken when issuing: later changes to the records do not alter the invoice.
  issuer jsonb,
  customer jsonb,
  payment_info text,
  footer text,
  issued_at timestamptz,
  issued_by uuid,
  record_seq bigint,
  record_timestamp text,
  record_hash text,
  previous_hash text,
  document_id uuid references public.documents (id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid default auth.uid(),
  unique (org_id, number),
  unique (org_id, record_seq),
  check (status = 'draft' or (number is not null and issue_date is not null and record_hash is not null)),
  check ((kind = 'rectifying') = (rectifies_id is not null))
);
create index invoices_org_id_idx on public.invoices (org_id, issue_date desc);
create index invoices_contact_idx on public.invoices (contact_id);
create index invoices_case_idx on public.invoices (case_id);
create index invoices_quote_idx on public.invoices (quote_id);
create index invoices_rectifies_idx on public.invoices (rectifies_id);
create index invoices_due_idx on public.invoices (due_date) where status = 'issued' and payment_status <> 'paid';

create table public.invoice_lines (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null default public.current_org_id() references public.organizations (id) on delete cascade,
  invoice_id uuid not null references public.invoices (id) on delete cascade,
  position int not null default 0,
  description text not null check (length(trim(description)) between 1 and 2000),
  quantity numeric(10, 2) not null default 1,
  unit_price numeric(12, 2) not null default 0,
  tax_rate numeric(5, 2) not null default 21 check (tax_rate in (0, 4, 10, 21)),
  amount numeric(12, 2) generated always as (round(quantity * unit_price, 2)) stored,
  created_at timestamptz not null default now()
);
create index invoice_lines_invoice_idx on public.invoice_lines (invoice_id, position);
create index invoice_lines_org_id_idx on public.invoice_lines (org_id);

create table public.invoice_payments (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null default public.current_org_id() references public.organizations (id) on delete cascade,
  invoice_id uuid not null references public.invoices (id) on delete restrict,
  paid_on date not null,
  -- Negative for refunds.
  amount numeric(12, 2) not null check (amount <> 0),
  method text not null default 'transfer' check (method in ('transfer', 'card', 'cash', 'direct_debit', 'other')),
  note text check (length(note) <= 500),
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid()
);
create index invoice_payments_invoice_idx on public.invoice_payments (invoice_id, paid_on);
create index invoice_payments_org_id_idx on public.invoice_payments (org_id);

-- -------------------------------------------------------------- integrity

-- Totals always come from the lines. VAT is rounded once per rate.
create function public.invoices_before_write()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    if old.status = 'issued' then
      raise exception 'issued invoices cannot be deleted';
    end if;
    return old;
  end if;
  if tg_op = 'UPDATE' and old.status = 'issued' then
    -- Only links to other records and the collection status may change.
    if (to_jsonb(new) - array['contact_id', 'case_id', 'quote_id', 'document_id', 'paid_amount', 'payment_status', 'updated_at'])
      is distinct from (to_jsonb(old) - array['contact_id', 'case_id', 'quote_id', 'document_id', 'paid_amount', 'payment_status', 'updated_at'])
      or (old.document_id is not null and new.document_id is distinct from old.document_id) then
      raise exception 'issued invoices cannot be changed';
    end if;
    new.updated_at := now();
    return new;
  end if;

  select coalesce(sum(t.base), 0), coalesce(sum(t.tax), 0),
    coalesce(jsonb_agg(jsonb_build_object('rate', t.tax_rate, 'base', t.base, 'tax', t.tax) order by t.tax_rate desc), '[]'::jsonb)
  into new.subtotal, new.tax_total, new.tax_breakdown
  from (select l.tax_rate, sum(l.amount) base, round(sum(l.amount) * l.tax_rate / 100, 2) tax
        from public.invoice_lines l where l.invoice_id = new.id group by l.tax_rate) t;
  new.irpf_total := round(new.subtotal * new.irpf_rate / 100, 2);
  new.total := new.subtotal + new.tax_total - new.irpf_total;
  new.updated_at := now();
  return new;
end;
$$;
create trigger invoices_before_write before insert or update or delete on public.invoices
  for each row execute function public.invoices_before_write();

-- Lines only change while the invoice is a draft. The lock avoids racing with issue_invoice().
create function public.invoice_lines_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_status text;
begin
  if tg_op = 'UPDATE' and (new.invoice_id <> old.invoice_id or new.org_id <> old.org_id) then
    raise exception 'a line cannot move to another invoice';
  end if;
  select status into v_status from public.invoices where id = coalesce(new.invoice_id, old.invoice_id) for update;
  if v_status = 'issued' then
    raise exception 'issued invoices cannot be changed';
  end if;
  return coalesce(new, old);
end;
$$;
create trigger invoice_lines_guard before insert or update or delete on public.invoice_lines
  for each row execute function public.invoice_lines_guard();

create function public.invoice_lines_touch()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.invoices set updated_at = now() where id = coalesce(new.invoice_id, old.invoice_id);
  return null;
end;
$$;
create trigger invoice_lines_touch after insert or update or delete on public.invoice_lines
  for each row execute function public.invoice_lines_touch();

-- Collected = payments + whatever issued rectifying invoices have offset.
create function public.refresh_invoice_payment(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  i public.invoices;
  v_paid numeric(12, 2);
begin
  select * into i from public.invoices where id = p_id for update;
  if not found or i.status <> 'issued' or i.kind = 'rectifying' then
    return;
  end if;
  v_paid := coalesce((select sum(amount) from public.invoice_payments where invoice_id = p_id), 0)
    - coalesce((select sum(total) from public.invoices where rectifies_id = p_id and status = 'issued'), 0);
  update public.invoices set paid_amount = v_paid,
    payment_status = case when v_paid >= i.total then 'paid' when v_paid > 0 then 'partial' else 'pending' end
  where id = p_id;
end;
$$;
revoke all on function public.refresh_invoice_payment(uuid) from public, anon, authenticated;

create function public.invoice_payments_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from public.invoices i where i.id = new.invoice_id and i.org_id = new.org_id
    and i.status = 'issued' and i.kind = 'standard') then
    raise exception 'payments need an issued invoice';
  end if;
  return new;
end;
$$;
create trigger invoice_payments_guard before insert on public.invoice_payments
  for each row execute function public.invoice_payments_guard();

create function public.invoice_payments_touch()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.refresh_invoice_payment(coalesce(new.invoice_id, old.invoice_id));
  return null;
end;
$$;
create trigger invoice_payments_touch after insert or delete on public.invoice_payments
  for each row execute function public.invoice_payments_touch();

create trigger invoices_audit after insert or update or delete on public.invoices
  for each row execute function public.audit_row_change();
create trigger invoice_payments_audit after insert or update or delete on public.invoice_payments
  for each row execute function public.audit_row_change();
create trigger invoice_settings_updated_at before update on public.invoice_settings
  for each row execute function public.set_updated_at();

-- ------------------------------------------------------------------ issue

-- Record fingerprint, as defined by the AEAT: SHA-256 in upper-case hex.
create function public.invoice_record_hash(
  p_tax_id text, p_number text, p_date date, p_type text, p_tax numeric, p_total numeric, p_previous text, p_timestamp text
)
returns text
language sql
immutable
set search_path = ''
as $$
  select upper(encode(sha256(convert_to(
    'IDEmisorFactura=' || trim(p_tax_id) || '&NumSerieFactura=' || trim(p_number)
    || '&FechaExpedicionFactura=' || to_char(p_date, 'DD-MM-YYYY') || '&TipoFactura=' || p_type
    || '&CuotaTotal=' || trim(to_char(p_tax, 'FM9999999990.00')) || '&ImporteTotal=' || trim(to_char(p_total, 'FM9999999990.00'))
    || '&Huella=' || coalesce(p_previous, '') || '&FechaHoraHusoGenRegistro=' || p_timestamp, 'UTF8')), 'hex'));
$$;

create function public.issue_invoice(p_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org uuid := public.current_org_id();
  i public.invoices;
  o public.invoices;
  c public.contacts;
  s public.invoice_settings;
  b jsonb;
  v_org_name text;
  v_today date := (now() at time zone 'Europe/Madrid')::date;
  v_series text;
  v_n int;
  v_number text;
  v_prev text;
  v_seq bigint;
  v_stamp text;
  v_off int;
begin
  if not coalesce(public.is_org_admin(), false) then
    raise exception 'forbidden';
  end if;
  select * into i from public.invoices where id = p_id and org_id = v_org for update;
  if not found or i.status <> 'draft' then
    raise exception 'invoice_not_draft';
  end if;
  if not exists (select 1 from public.invoice_lines where invoice_id = p_id) then
    raise exception 'invoice_without_lines';
  end if;
  if i.kind = 'standard' and i.total <= 0 then
    raise exception 'invoice_total_not_positive';
  end if;
  if coalesce(trim(i.tax_note), '') = '' and exists (select 1 from public.invoice_lines where invoice_id = p_id and tax_rate = 0) then
    raise exception 'tax_note_required';
  end if;
  if i.operation_date > v_today then
    raise exception 'operation_date_in_future';
  end if;

  select name, coalesce(settings -> 'branding', '{}'::jsonb) into v_org_name, b from public.organizations where id = v_org;
  if coalesce(trim(b ->> 'legal_name'), '') = '' or coalesce(trim(b ->> 'tax_id'), '') = '' or coalesce(trim(b ->> 'address'), '') = '' then
    raise exception 'issuer_data_missing';
  end if;
  select * into c from public.contacts where id = i.contact_id;
  if coalesce(trim(c.tax_id), '') = '' or coalesce(trim(c.address ->> 'street'), '') = '' then
    raise exception 'customer_data_missing';
  end if;

  if i.kind = 'rectifying' then
    select * into o from public.invoices where id = i.rectifies_id for update;
    if coalesce(trim(i.rectify_reason), '') = '' then
      raise exception 'rectify_reason_required';
    end if;
    -- All the rectifying invoices together cannot exceed the original.
    if i.total >= 0 or o.total + i.total
      + coalesce((select sum(total) from public.invoices where rectifies_id = o.id and status = 'issued'), 0) < 0 then
      raise exception 'rectifying_amount_invalid';
    end if;
  end if;

  select * into s from public.invoice_settings where org_id = v_org;
  v_series := case when i.kind = 'rectifying' then coalesce(s.rectifying_series, 'R') else coalesce(s.series, 'F') end;

  -- Both rows stay locked until commit: no gaps and no two invoices with the same previous record.
  insert into public.invoice_counters (org_id, series, year, last, last_date)
  values (v_org, v_series, extract(year from v_today)::int, 1, v_today)
  on conflict (org_id, series, year) do update set last = public.invoice_counters.last + 1, last_date = excluded.last_date
  returning last into v_n;
  v_number := v_series || extract(year from v_today)::int || '-' || lpad(v_n::text, greatest(4, length(v_n::text)), '0');

  insert into public.invoice_chain (org_id) values (v_org) on conflict (org_id) do nothing;
  select seq + 1, last_hash into v_seq, v_prev from public.invoice_chain where org_id = v_org for update;

  v_off := round(extract(epoch from (now() at time zone 'Europe/Madrid') - (now() at time zone 'UTC')) / 3600)::int;
  v_stamp := to_char(now() at time zone 'Europe/Madrid', 'YYYY-MM-DD"T"HH24:MI:SS') || '+' || lpad(v_off::text, 2, '0') || ':00';

  update public.invoices set
    status = 'issued', series = v_series, number = v_number, issue_date = v_today,
    due_date = case when i.due_date is null then v_today + coalesce(s.due_days, 30) else greatest(i.due_date, v_today) end,
    issuer = jsonb_build_object('name', b ->> 'legal_name', 'tax_id', upper(trim(b ->> 'tax_id')), 'address', b ->> 'address',
      'email', b ->> 'email', 'phone', b ->> 'phone'),
    customer = jsonb_build_object('name', coalesce(nullif(trim(c.legal_name), ''), c.name), 'tax_id', upper(trim(c.tax_id)), 'address', c.address),
    payment_info = s.iban, footer = s.footer,
    payment_status = case when i.kind = 'rectifying' then 'paid' else 'pending' end,
    issued_at = now(), issued_by = auth.uid(), record_seq = v_seq, record_timestamp = v_stamp, previous_hash = v_prev,
    -- The record's total is base + VAT: income tax withheld is not deducted.
    record_hash = public.invoice_record_hash(upper(trim(b ->> 'tax_id')), v_number, v_today, i.aeat_type, i.tax_total, i.subtotal + i.tax_total, v_prev, v_stamp)
  where id = p_id
  returning record_hash into v_prev;
  update public.invoice_chain set seq = v_seq, last_hash = v_prev where org_id = v_org;

  if i.kind = 'rectifying' then
    perform public.refresh_invoice_payment(i.rectifies_id);
  end if;
  return v_number;
end;
$$;

-- Draft that cancels an issued invoice; its lines can be edited for a partial correction.
create function public.create_rectifying_invoice(p_id uuid, p_type text, p_reason text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  o public.invoices;
  v_id uuid;
begin
  if coalesce(public.current_user_role(), 'readonly') not in ('owner', 'admin', 'manager') then
    raise exception 'forbidden';
  end if;
  select * into o from public.invoices
  where id = p_id and org_id = public.current_org_id() and status = 'issued' and kind = 'standard' for update;
  if not found then
    raise exception 'invoice_not_issued';
  end if;
  if p_type not in ('R1', 'R2', 'R3', 'R4') or coalesce(trim(p_reason), '') = '' then
    raise exception 'rectify_reason_required';
  end if;
  insert into public.invoices (org_id, contact_id, case_id, kind, aeat_type, rectifies_id, rectify_reason, irpf_rate, tax_note)
  values (o.org_id, o.contact_id, o.case_id, 'rectifying', p_type, o.id, trim(p_reason), o.irpf_rate, o.tax_note)
  returning id into v_id;
  insert into public.invoice_lines (org_id, invoice_id, position, description, quantity, unit_price, tax_rate)
  select org_id, v_id, position, description, -quantity, unit_price, tax_rate from public.invoice_lines where invoice_id = o.id;
  return v_id;
end;
$$;

revoke all on function public.issue_invoice(uuid) from public, anon;
revoke all on function public.create_rectifying_invoice(uuid, text, text) from public, anon;
grant execute on function public.issue_invoice(uuid) to authenticated;
grant execute on function public.create_rectifying_invoice(uuid, text, text) to authenticated;

-- ------------------------------------------------------------------- RLS

alter table public.invoice_settings enable row level security;
alter table public.invoice_counters enable row level security;
alter table public.invoice_chain enable row level security;
alter table public.invoices enable row level security;
alter table public.invoice_lines enable row level security;
alter table public.invoice_payments enable row level security;

revoke all on public.invoice_counters, public.invoice_chain from anon, authenticated;
revoke all on public.invoice_settings, public.invoices, public.invoice_lines, public.invoice_payments from anon;

-- Everything about numbering, totals and records is out of reach for users:
-- they can only write the columns below, and the rest is set by the functions.
revoke insert, update on public.invoices from authenticated;
grant insert (contact_id, case_id, quote_id, operation_date, due_date, notes, tax_note, irpf_rate) on public.invoices to authenticated;
grant update (contact_id, case_id, operation_date, due_date, notes, tax_note, irpf_rate, rectify_reason, document_id) on public.invoices to authenticated;
revoke update on public.invoice_payments from authenticated;

create function public.can_manage_invoices(p_org uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_org = public.current_org_id() and coalesce(public.current_user_role(), 'readonly') in ('owner', 'admin', 'manager');
$$;
revoke all on function public.can_manage_invoices(uuid) from public, anon;
grant execute on function public.can_manage_invoices(uuid) to authenticated;

create policy invoice_settings_select on public.invoice_settings for select to authenticated using (public.can_manage_invoices(org_id));
create policy invoice_settings_insert on public.invoice_settings for insert to authenticated
  with check (org_id = public.current_org_id() and public.is_org_admin());
create policy invoice_settings_update on public.invoice_settings for update to authenticated
  using (org_id = public.current_org_id() and public.is_org_admin())
  with check (org_id = public.current_org_id() and public.is_org_admin());

create policy invoices_select on public.invoices for select to authenticated using (public.can_manage_invoices(org_id));
create policy invoices_insert on public.invoices for insert to authenticated
  with check (public.can_manage_invoices(org_id)
    and exists (select 1 from public.contacts c where c.id = invoices.contact_id and c.org_id = invoices.org_id));
create policy invoices_update on public.invoices for update to authenticated
  using (public.can_manage_invoices(org_id))
  with check (public.can_manage_invoices(org_id)
    and exists (select 1 from public.contacts c where c.id = invoices.contact_id and c.org_id = invoices.org_id));
create policy invoices_delete on public.invoices for delete to authenticated
  using (public.can_manage_invoices(org_id) and status = 'draft');

create policy invoice_lines_all on public.invoice_lines for all to authenticated
  using (public.can_manage_invoices(org_id))
  with check (public.can_manage_invoices(org_id)
    and exists (select 1 from public.invoices i where i.id = invoice_lines.invoice_id and i.org_id = invoice_lines.org_id));

create policy invoice_payments_select on public.invoice_payments for select to authenticated using (public.can_manage_invoices(org_id));
create policy invoice_payments_insert on public.invoice_payments for insert to authenticated
  with check (public.can_manage_invoices(org_id) and created_by = auth.uid());
create policy invoice_payments_delete on public.invoice_payments for delete to authenticated
  using (org_id = public.current_org_id() and public.is_org_admin());

-- Merging contacts also moves their invoices; the printed data does not change.
create or replace function public.contacts_move_on_merge()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.messages set contact_id = new.merged_into where contact_id = new.id;
  update public.portal_access set contact_id = new.merged_into where contact_id = new.id;
  update public.signature_requests set contact_id = new.merged_into where contact_id = new.id;
  update public.invoices set contact_id = new.merged_into where contact_id = new.id;
  return null;
end;
$$;
