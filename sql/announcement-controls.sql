-- Schema and secure owner/admin controls for the announcement module.
-- Apply this once to the existing AnimePlex database. Already applied to the live project.

-- Keep the existing admin-owned table; only published fields are readable by app clients.
alter table public.app_announcements
  add column if not exists action_label text,
  add column if not exists image_url text,
  add column if not exists min_version text,
  add column if not exists max_version text;
alter table public.app_announcements enable row level security;
grant select (id, title, body, type, is_active, action_url, action_label, image_url, min_version, max_version, created_at)
  on public.app_announcements to anon, authenticated;
create policy "animeplex_app_read_active_announcements"
  on public.app_announcements for select to anon, authenticated
  using (is_active is true);

-- Owner/admin-only management. App guests may read active public fields only.
create or replace function public.animeplex_admin_list_announcements()
returns table(id uuid,title text,body text,type text,is_active boolean,action_url text,action_label text,image_url text,min_version text,max_version text,created_at timestamptz,updated_at timestamptz)
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or not exists(select 1 from public.admin_members m where m.user_id=auth.uid() and m.is_active and m.role in ('owner','admin')) then
    raise exception 'Owner/admin permission required' using errcode='42501';
  end if;
  return query select a.id,a.title,a.body,a.type,a.is_active,a.action_url,a.action_label,a.image_url,a.min_version,a.max_version,a.created_at,a.updated_at from public.app_announcements a order by a.created_at desc;
end;
$$;
create or replace function public.animeplex_admin_save_announcement(p_id uuid,p_title text,p_body text,p_type text,p_action_url text,p_action_label text,p_image_url text,p_min_version text,p_max_version text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare result_id uuid; t text:=btrim(coalesce(p_title,'')); b text:=btrim(coalesce(p_body,'')); u text:=nullif(btrim(coalesce(p_action_url,'')),''); l text:=nullif(btrim(coalesce(p_action_label,'')),''); img text:=nullif(btrim(coalesce(p_image_url,'')),''); lo text:=nullif(btrim(coalesce(p_min_version,'')),''); hi text:=nullif(btrim(coalesce(p_max_version,'')),'');
begin
  if auth.uid() is null or not exists(select 1 from public.admin_members m where m.user_id=auth.uid() and m.is_active and m.role in ('owner','admin')) then
    raise exception 'Owner/admin permission required' using errcode='42501';
  end if;
  if char_length(t) not between 1 and 120 or char_length(b) not between 1 and 4000 or p_type is null or p_type not in ('info','warning','update') then raise exception 'Invalid title, message or type'; end if;
  if u is not null and (length(u)>1800 or u !~* '^https://[^[:space:]/?#@]+([/?#][^[:space:]]*)?$') then raise exception 'Use a public HTTPS action link'; end if;
  if img is not null and (length(img)>1800 or img !~* '^https://[^[:space:]/?#@]+([/?#][^[:space:]]*)?$') then raise exception 'Use a public HTTPS image link'; end if;
  if l is not null and length(l)>80 then raise exception 'Action label too long'; end if;
  if (lo is not null and lo !~ '^[0-9]+([.][0-9]+){0,3}$') or (hi is not null and hi !~ '^[0-9]+([.][0-9]+){0,3}$') then raise exception 'Use a dotted version number'; end if;
  if p_id is null then
    insert into public.app_announcements(title,body,type,is_active,action_url,action_label,image_url,min_version,max_version,created_by) values(t,b,p_type,false,u,l,img,lo,hi,auth.uid()) returning id into result_id;
  else
    update public.app_announcements a set title=t,body=b,type=p_type,action_url=u,action_label=l,image_url=img,min_version=lo,max_version=hi,updated_at=now()
      where a.id=p_id and a.is_active is false returning a.id into result_id;
    if result_id is null then raise exception 'Pause a published announcement before editing'; end if;
  end if;
  return result_id;
end;
$$;
create or replace function public.animeplex_admin_set_announcement_active(p_id uuid,p_active boolean)
returns uuid language plpgsql security definer set search_path = '' as $$
declare result_id uuid;
begin
  if auth.uid() is null or not exists(select 1 from public.admin_members m where m.user_id=auth.uid() and m.is_active and m.role in ('owner','admin')) then
    raise exception 'Owner/admin permission required' using errcode='42501';
  end if;
  if p_id is null or p_active is null then raise exception 'Invalid announcement'; end if;
  update public.app_announcements a set is_active=p_active,updated_at=now() where a.id=p_id returning a.id into result_id;
  if result_id is null then raise exception 'Announcement not found'; end if;
  return result_id;
end;
$$;
revoke all on function public.animeplex_admin_list_announcements() from public,anon,authenticated;
revoke all on function public.animeplex_admin_save_announcement(uuid,text,text,text,text,text,text,text,text) from public,anon,authenticated;
revoke all on function public.animeplex_admin_set_announcement_active(uuid,boolean) from public,anon,authenticated;
grant execute on function public.animeplex_admin_list_announcements() to authenticated;
grant execute on function public.animeplex_admin_save_announcement(uuid,text,text,text,text,text,text,text,text) to authenticated;
grant execute on function public.animeplex_admin_set_announcement_active(uuid,boolean) to authenticated;
