begin;

-- The existing workspace-membership requirement is unchanged for ordinary
-- grants. A pilot reviewer has explicit book-only access and joins no workspace.
alter table public.book_memberships
  add column book_only_reviewer boolean not null default false,
  add constraint book_only_reviewers_cannot_write
    check (not book_only_reviewer or role = 'reviewer');

create or replace function public.has_book_access(target_book_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.book_memberships bm
    join public.books b on b.id = bm.book_id
    where bm.book_id = target_book_id and bm.user_id = auth.uid()
      and (bm.book_only_reviewer or exists (
        select 1 from public.organization_memberships om
        where om.organization_id = b.organization_id and om.user_id = bm.user_id
      ))
  );
$$;

-- Protect the new grant's scope and retain all existing owner/author/editor rows.
revoke insert, update, delete on public.book_memberships from public, anon, authenticated;

create function public.set_book_reviewer(p_book_id uuid, p_user_id uuid, p_enabled boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_book_owner(p_book_id) or p_user_id is null or p_user_id = auth.uid() or p_enabled is null then
    raise exception 'reviewer access denied' using errcode = '42501';
  end if;
  perform 1 from public.books where id = p_book_id for update;
  if not public.is_book_owner(p_book_id) then
    raise exception 'reviewer access denied' using errcode = '42501';
  end if;
  if p_enabled then
    if not exists (select 1 from public.profiles where id = p_user_id) then
      raise exception 'account is not available' using errcode = '22023';
    end if;
    insert into public.book_memberships (book_id,user_id,role,book_only_reviewer)
    values (p_book_id,p_user_id,'reviewer',true)
    on conflict (book_id,user_id) do nothing;
    if not found and not exists (
      select 1 from public.book_memberships
      where book_id=p_book_id and user_id=p_user_id and book_only_reviewer
    ) then
      raise exception 'existing book role unchanged' using errcode = '22023';
    end if;
  else
    delete from public.book_memberships where book_id=p_book_id and user_id=p_user_id and book_only_reviewer;
  end if;
end;
$$;
revoke all on function public.set_book_reviewer(uuid,uuid,boolean) from public, anon, authenticated;
grant execute on function public.set_book_reviewer(uuid,uuid,boolean) to authenticated;

create table public.contributor_profiles (
  book_id uuid not null,
  user_id uuid not null,
  display_name text not null check (char_length(display_name) between 1 and 100),
  credentials text check (char_length(credentials) <= 160),
  bio text check (char_length(bio) <= 1600),
  photo_mime text check (photo_mime in ('image/png','image/jpeg')),
  photo_base64 text check (char_length(photo_base64) <= 349528),
  has_photo boolean generated always as (photo_base64 is not null) stored,
  updated_at timestamptz not null default now(),
  primary key (book_id,user_id),
  foreign key (book_id,user_id) references public.book_memberships (book_id,user_id) on delete cascade,
  check ((photo_mime is null) = (photo_base64 is null))
);
alter table public.contributor_profiles enable row level security;
revoke all on public.contributor_profiles from public, anon, authenticated;
grant select on public.contributor_profiles to authenticated;
create policy contributor_profiles_book_read on public.contributor_profiles for select to authenticated
using (public.has_book_access(book_id));

create function public.save_contributor_profile(
  p_book_id uuid, p_display_name text, p_credentials text, p_bio text,
  p_photo_mime text, p_photo_base64 text, p_remove_photo boolean
)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_user_id uuid := auth.uid();
  v_photo bytea;
begin
  if not public.has_book_access(p_book_id) then
    raise exception 'profile access denied' using errcode = '42501';
  end if;
  perform 1 from public.books where id=p_book_id for share;
  if not public.has_book_access(p_book_id) then
    raise exception 'profile access denied' using errcode = '42501';
  end if;
  if (p_photo_mime is null) <> (p_photo_base64 is null) or
     (p_remove_photo and p_photo_base64 is not null) then
    raise exception 'invalid photo option' using errcode = '22023';
  end if;
  if p_photo_base64 is not null then
    if char_length(p_photo_base64)>349528 or p_photo_mime not in ('image/png','image/jpeg')
       or p_photo_base64 !~ '^[A-Za-z0-9+/]+={0,2}$' then
      raise exception 'invalid photo' using errcode = '22023';
    end if;
    v_photo := decode(p_photo_base64,'base64');
    if octet_length(v_photo)>262144 or
       (p_photo_mime='image/png' and substring(v_photo from 1 for 8)<>decode('89504e470d0a1a0a','hex')) or
       (p_photo_mime='image/jpeg' and substring(v_photo from 1 for 3)<>decode('ffd8ff','hex')) then
      raise exception 'invalid photo' using errcode = '22023';
    end if;
  end if;
  insert into public.contributor_profiles (book_id,user_id,display_name,credentials,bio,photo_mime,photo_base64)
  values (p_book_id,v_user_id,btrim(p_display_name),nullif(btrim(p_credentials),''),nullif(btrim(p_bio),''),p_photo_mime,p_photo_base64)
  on conflict (book_id,user_id) do update set
    display_name=excluded.display_name, credentials=excluded.credentials, bio=excluded.bio,
    photo_mime=case when p_remove_photo then null else coalesce(excluded.photo_mime,contributor_profiles.photo_mime) end,
    photo_base64=case when p_remove_photo then null else coalesce(excluded.photo_base64,contributor_profiles.photo_base64) end,
    updated_at=now();
end;
$$;
revoke all on function public.save_contributor_profile(uuid,text,text,text,text,text,boolean) from public, anon, authenticated;
grant execute on function public.save_contributor_profile(uuid,text,text,text,text,text,boolean) to authenticated;

-- Append-only, revision-bound editorial history. An author ID is deliberately
-- retained without a profile FK, consistent with anonymized account deletion.
create table public.chapter_reviews (
  id uuid primary key default gen_random_uuid(),
  book_id uuid not null,
  node_id uuid not null,
  node_version bigint not null,
  author_id uuid not null,
  decision text not null check (decision in ('reviewed','changes_requested')),
  note text check (char_length(note)<=4000),
  created_at timestamptz not null default clock_timestamp(),
  foreign key (node_id,book_id) references public.manuscript_nodes (id,book_id) on delete cascade,
  foreign key (node_id,node_version) references public.manuscript_revisions (node_id,version) on delete cascade,
  check (decision<>'changes_requested' or coalesce(char_length(note),0)>0)
);
create index chapter_reviews_book_chapter_time_idx on public.chapter_reviews (book_id,node_id,created_at desc,id desc);
alter table public.chapter_reviews enable row level security;
revoke all on public.chapter_reviews from public, anon, authenticated;
grant select on public.chapter_reviews to authenticated;
create policy chapter_reviews_book_read on public.chapter_reviews for select to authenticated
using (public.has_book_access(book_id));

create function public.add_chapter_review(
  p_book_id uuid, p_node_id uuid, p_node_version bigint, p_decision text, p_note text
)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_user_id uuid := auth.uid();
  v_version bigint;
  v_review_id uuid;
begin
  if not public.has_book_access(p_book_id) then
    raise exception 'review access denied' using errcode = '42501';
  end if;
  perform 1 from public.books where id=p_book_id for share;
  if not public.has_book_access(p_book_id) or not exists (
    select 1 from public.book_memberships
    where book_id=p_book_id and user_id=v_user_id and role in ('owner','author','editor','reviewer')
  ) then
    raise exception 'review access denied' using errcode = '42501';
  end if;
  select content_version into v_version
    from public.manuscript_nodes
    where id=p_node_id and book_id=p_book_id and kind='chapter'
    for share;
  if not found then
    raise exception 'chapter review access denied' using errcode = '42501';
  end if;
  if v_version is distinct from p_node_version then
    raise exception 'chapter revision changed' using errcode = '40001';
  end if;
  insert into public.chapter_reviews (book_id,node_id,node_version,author_id,decision,note)
  values(p_book_id,p_node_id,v_version,v_user_id,p_decision,nullif(btrim(p_note),''))
  returning id into v_review_id;
  return v_review_id;
end;
$$;
revoke all on function public.add_chapter_review(uuid,uuid,bigint,text,text) from public, anon, authenticated;
grant execute on function public.add_chapter_review(uuid,uuid,bigint,text,text) to authenticated;
-- Only each reviewer's latest entry on the current chapter version counts.
create function public.book_review_progress(p_book_id uuid)
returns table (node_id uuid, reviewer_count bigint, changes_requested boolean)
language sql stable security invoker set search_path = '' as $$
  with latest as (
    select distinct on (r.node_id,r.author_id) r.node_id,r.author_id,r.decision
    from public.chapter_reviews r
    join public.manuscript_nodes n on n.id=r.node_id and n.content_version=r.node_version
    where r.book_id=p_book_id and n.kind='chapter'
    order by r.node_id,r.author_id,r.created_at desc,r.id desc
  )
  select latest.node_id,count(*),bool_or(latest.decision='changes_requested')
  from latest group by latest.node_id;
$$;
revoke all on function public.book_review_progress(uuid) from public, anon, authenticated;
grant execute on function public.book_review_progress(uuid) to authenticated;

commit;
