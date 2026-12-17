-- IA propia: configuración por organización para un modelo auto-alojado (Ollama).
-- Guardada en organizations.settings.ai, igual que la identidad de empresa (branding).

create function public.set_org_ai_settings(p_settings jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_current jsonb;
begin
  if coalesce(public.current_user_role(), 'readonly') not in ('owner', 'admin') then
    raise exception 'forbidden';
  end if;
  if jsonb_typeof(p_settings) is distinct from 'object' then
    raise exception 'invalid settings';
  end if;
  if p_settings ->> 'endpoint' is not null
     and (length(p_settings ->> 'endpoint') > 300
          or p_settings ->> 'endpoint' !~ '^https?://\S+$'
          or p_settings ->> 'endpoint' ~ '\s') then
    raise exception 'invalid endpoint';
  end if;

  select coalesce(settings -> 'ai', '{}'::jsonb) into v_current
  from public.organizations where id = public.current_org_id();

  update public.organizations
  set settings = jsonb_set(
    coalesce(settings, '{}'::jsonb), '{ai}',
    jsonb_strip_nulls(jsonb_build_object(
      'enabled', coalesce((p_settings ->> 'enabled')::boolean, (v_current ->> 'enabled')::boolean, false),
      'endpoint', left(coalesce(p_settings ->> 'endpoint', v_current ->> 'endpoint', ''), 300),
      'model', left(coalesce(p_settings ->> 'model', v_current ->> 'model', ''), 120)
    ))
  )
  where id = public.current_org_id();
end;
$$;

revoke all on function public.set_org_ai_settings(jsonb) from public, anon;
grant execute on function public.set_org_ai_settings(jsonb) to authenticated;
