-- Client portal (access links, no passwords) and electronic signature.
-- The portal never touches the database as `anon`: the app server validates the
-- link and queries with the service role, always filtered by that contact.
-- Requires 20261217000100_communications.sql.

-- ------------------------------------------------- what the client can see
-- Nothing is visible to a client until someone shares it explicitly.

alter table public.cases add column portal_visible boolean not null default false;
alter table public.documents add column portal_visible boolean not null default false;

-- ------------------------------------------------------------ access links

create table public.portal_access (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null default public.current_org_id() references public.organizations (id) on delete cascade,
  contact_id uuid not null references public.contacts (id) on delete cascade,
  -- SHA-256 of the link's token; the token itself is shown once and never stored.
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  expires_at timestamptz not null,
  revoked_at timestamptz,
  last_used_at timestamptz,
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid()
);
create index portal_access_org_id_idx on public.portal_access (org_id);
create index portal_access_contact_idx on public.portal_access (contact_id, created_at desc);

alter table public.portal_access enable row level security;

create policy portal_access_select on public.portal_access
  for select to authenticated
  using (exists (select 1 from public.contacts c where c.id = portal_access.contact_id
    and public.can_view_contact(c.id, c.owner_id, c.org_id)));
create policy portal_access_insert on public.portal_access
  for insert to authenticated
  with check (
    org_id = public.current_org_id()
    and created_by = auth.uid()
    and revoked_at is null and last_used_at is null
    and expires_at <= now() + interval '366 days'
    and exists (select 1 from public.contacts c where c.id = portal_access.contact_id and not c.archived
      and public.can_edit_contact(c.id, c.owner_id, c.org_id)));

create function public.revoke_portal_access(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.portal_access a set revoked_at = now()
  where a.id = p_id and a.revoked_at is null
    and exists (select 1 from public.contacts c where c.id = a.contact_id
      and public.can_edit_contact(c.id, c.owner_id, c.org_id));
  if not found then
    raise exception 'access not found';
  end if;
end;
$$;
revoke all on function public.revoke_portal_access(uuid) from public, anon;
grant execute on function public.revoke_portal_access(uuid) to authenticated;

-- --------------------------------------------------------------- signature

create table public.signature_requests (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations (id) on delete cascade,
  contact_id uuid not null references public.contacts (id) on delete restrict,
  document_id uuid not null references public.documents (id) on delete restrict,
  quote_id uuid references public.quotes (id) on delete set null,
  message text check (length(message) <= 2000),
  status text not null default 'pending' check (status in ('pending', 'signed', 'declined', 'cancelled')),
  provider text not null default 'internal',
  provider_ref text,
  expires_at timestamptz not null,
  -- Fingerprint of the exact file the client is asked to sign.
  document_sha256 text not null check (document_sha256 ~ '^[0-9a-f]{64}$'),
  signer_name text,
  signer_tax_id text,
  signer_ip text,
  signer_user_agent text,
  consent_text text,
  portal_access_id uuid references public.portal_access (id) on delete set null,
  signed_at timestamptz,
  signed_document_id uuid references public.documents (id) on delete restrict,
  signed_sha256 text,
  decline_reason text check (length(decline_reason) <= 1000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references auth.users (id) on delete set null
);
create index signature_requests_org_id_idx on public.signature_requests (org_id, created_at desc);
create index signature_requests_contact_idx on public.signature_requests (contact_id, created_at desc);
create index signature_requests_document_idx on public.signature_requests (document_id);
create unique index signature_requests_one_pending_idx on public.signature_requests (document_id) where status = 'pending';

create trigger signature_requests_updated_at before update on public.signature_requests
  for each row execute function public.set_updated_at();

create table public.signature_events (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations (id) on delete cascade,
  request_id uuid not null references public.signature_requests (id) on delete cascade,
  kind text not null check (kind in ('created', 'viewed', 'signed', 'declined', 'cancelled')),
  ip text,
  user_agent text,
  actor_id uuid,
  created_at timestamptz not null default now()
);
create index signature_events_request_idx on public.signature_events (request_id, created_at);
create index signature_events_org_id_idx on public.signature_events (org_id);

-- Evidence: a closed request and its trail can never be altered or deleted.
create function public.signature_evidence_immutable()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_table_name = 'signature_requests' and tg_op = 'UPDATE' then
    -- Contact merges may re-point the row; nothing else may change.
    if old.status = 'pending'
      or (to_jsonb(new) - array['contact_id', 'updated_at', 'quote_id', 'portal_access_id', 'created_by'])
       = (to_jsonb(old) - array['contact_id', 'updated_at', 'quote_id', 'portal_access_id', 'created_by']) then
      return new;
    end if;
  end if;
  raise exception 'signature evidence is immutable';
end;
$$;

create trigger signature_requests_immutable before update or delete on public.signature_requests
  for each row execute function public.signature_evidence_immutable();
create trigger signature_events_immutable before update or delete on public.signature_events
  for each row execute function public.signature_evidence_immutable();

alter table public.signature_requests enable row level security;
alter table public.signature_events enable row level security;

-- Read only for users: every write goes through the server, so nobody in the
-- company can fabricate a signature.
create policy signature_requests_select on public.signature_requests
  for select to authenticated
  using (exists (select 1 from public.documents d where d.id = signature_requests.document_id
    and public.can_view_document(d.case_id, d.contact_id, d.created_by, d.org_id)));
create policy signature_events_select on public.signature_events
  for select to authenticated
  using (exists (select 1 from public.signature_requests r where r.id = signature_events.request_id));

-- Closes a request and files the signed PDF in a single step. Returns the new
-- document, or null if the request was no longer pending (signed twice,
-- cancelled meanwhile or expired).
create function public.complete_signature(
  p_id uuid, p_name text, p_tax_id text, p_ip text, p_user_agent text, p_consent text,
  p_access uuid, p_signed_at timestamptz, p_path text, p_file_name text, p_size bigint, p_sha256 text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.signature_requests;
  d public.documents;
  v_doc uuid;
begin
  select * into r from public.signature_requests where id = p_id for update;
  if not found or r.status <> 'pending' or r.expires_at < now() then
    return null;
  end if;
  select * into d from public.documents where id = r.document_id;

  insert into public.documents (org_id, case_id, contact_id, name, storage_path, mime_type, size_bytes,
    version, parent_document_id, tags, portal_visible, created_by)
  values (r.org_id, d.case_id, d.contact_id, p_file_name, p_path, 'application/pdf', p_size,
    d.version + 1, d.id, array(select distinct unnest(d.tags || array['firmado'])), true, r.created_by)
  returning id into v_doc;

  update public.signature_requests set status = 'signed', signer_name = p_name, signer_tax_id = p_tax_id,
    signer_ip = p_ip, signer_user_agent = p_user_agent, consent_text = p_consent, portal_access_id = p_access,
    signed_at = p_signed_at, signed_document_id = v_doc, signed_sha256 = p_sha256
  where id = p_id;
  insert into public.signature_events (org_id, request_id, kind, ip, user_agent)
  values (r.org_id, p_id, 'signed', p_ip, p_user_agent);

  -- Signing a quote accepts it.
  update public.quotes set status = 'accepted' where id = r.quote_id and status in ('draft', 'sent');

  if r.created_by is not null then
    insert into public.notifications (org_id, user_id, kind, payload)
    values (r.org_id, r.created_by, 'signature_signed',
      jsonb_build_object('document_id', v_doc, 'document', d.name, 'signer', p_name));
  end if;
  return v_doc;
end;
$$;

create function public.close_signature(p_id uuid, p_status text, p_reason text, p_ip text, p_user_agent text, p_actor uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.signature_requests;
begin
  if p_status not in ('declined', 'cancelled') then
    raise exception 'invalid status';
  end if;
  update public.signature_requests set status = p_status, decline_reason = left(p_reason, 1000)
  where id = p_id and status = 'pending'
  returning * into r;
  if not found then
    return false;
  end if;
  insert into public.signature_events (org_id, request_id, kind, ip, user_agent, actor_id)
  values (r.org_id, p_id, p_status, p_ip, p_user_agent, p_actor);
  if p_status = 'declined' and r.created_by is not null then
    insert into public.notifications (org_id, user_id, kind, payload)
    select r.org_id, r.created_by, 'signature_declined',
      jsonb_build_object('document_id', d.id, 'document', d.name, 'reason', left(p_reason, 200))
    from public.documents d where d.id = r.document_id;
  end if;
  return true;
end;
$$;

revoke all on function public.complete_signature(uuid, text, text, text, text, text, uuid, timestamptz, text, text, bigint, text) from public, anon, authenticated;
revoke all on function public.close_signature(uuid, text, text, text, text, uuid) from public, anon, authenticated;
grant execute on function public.complete_signature(uuid, text, text, text, text, text, uuid, timestamptz, text, text, bigint, text) to service_role;
grant execute on function public.close_signature(uuid, text, text, text, text, uuid) to service_role;

-- --------------------------------------------------------- contact merges
-- merge_contacts() predates these tables; it marks the duplicate with
-- merged_into, and this moves the rest of its history to the primary.

create function public.contacts_move_on_merge()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.messages set contact_id = new.merged_into where contact_id = new.id;
  update public.portal_access set contact_id = new.merged_into where contact_id = new.id;
  update public.signature_requests set contact_id = new.merged_into where contact_id = new.id;
  return null;
end;
$$;
revoke all on function public.contacts_move_on_merge() from public, anon, authenticated;

create trigger contacts_move_on_merge after update of merged_into on public.contacts
  for each row when (new.merged_into is not null and old.merged_into is distinct from new.merged_into)
  execute function public.contacts_move_on_merge();
