\set ON_ERROR_STOP on
begin;
do $$begin
 if has_table_privilege('service_role','public.contributor_profiles','SELECT') or
    has_table_privilege('service_role','public.chapter_reviews','SELECT') or
    has_table_privilege('service_role','public.manuscript_nodes','SELECT') or
    has_table_privilege('anon','public.books','SELECT') or
    has_function_privilege('anon','public.add_chapter_review(uuid,uuid,bigint,text,text)','EXECUTE') then
   raise exception 'unintended application data API grant';
 end if;
 if not has_column_privilege('service_role','public.book_deletion_tasks','completed_at','UPDATE') then
   raise exception 'book lifecycle worker lost its cleanup grant';
 end if;
end$$;
set local role service_role;
do $$begin
 if public.legacy_shared_backend_probe_read() is distinct from 'existing-data' then
   raise exception 'existing app service path did not preserve its grants or records';
 end if;
end$$;
reset role;
insert into auth.users(id,email) values
 ('00000000-0000-4000-8000-000000000011','owner@example.test'),
 ('00000000-0000-4000-8000-000000000012','reviewer@example.test'),
 ('00000000-0000-4000-8000-000000000013','outsider@example.test');
insert into books(id,organization_id,title,created_by)
 select b.id,om.organization_id,'Synthetic textbook',om.user_id
 from organization_memberships om cross join (values
 ('10000000-0000-4000-8000-000000000011'::uuid),
 ('10000000-0000-4000-8000-000000000012'::uuid)) b(id)
 where om.user_id='00000000-0000-4000-8000-000000000011';
insert into manuscript_nodes(id,book_id,kind,title,created_by,updated_by) values
 ('20000000-0000-4000-8000-000000000011','10000000-0000-4000-8000-000000000011','chapter','Draft chapter','00000000-0000-4000-8000-000000000011','00000000-0000-4000-8000-000000000011'),
 ('20000000-0000-4000-8000-000000000012','10000000-0000-4000-8000-000000000012','chapter','Separate chapter','00000000-0000-4000-8000-000000000011','00000000-0000-4000-8000-000000000011');
-- A normal workspace membership without a pilot grant still needs the
-- original organization membership to be visible.
insert into book_memberships(book_id,user_id,role) values
 ('10000000-0000-4000-8000-000000000011','00000000-0000-4000-8000-000000000013','viewer');
set local role authenticated;
set local request.jwt.claim.sub='00000000-0000-4000-8000-000000000011';
select set_book_reviewer('10000000-0000-4000-8000-000000000011','00000000-0000-4000-8000-000000000012',true);
set local request.jwt.claim.sub='00000000-0000-4000-8000-000000000012';
select save_contributor_profile('10000000-0000-4000-8000-000000000011','Sample Reviewer','MD','Test-only bio','image/png','iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aFHsAAAAASUVORK5CYII=',false);
select add_chapter_review('10000000-0000-4000-8000-000000000011','20000000-0000-4000-8000-000000000011',1,'changes_requested','Review the terminology.');
do $$begin
 if (select count(*) from books)<>1 or (select count(*) from organizations)<>1 then raise exception 'access was not confined to the invited book';end if;
 if not exists(select 1 from chapter_reviews where author_id=auth.uid() and node_version=1 and decision='changes_requested') then raise exception 'review attribution missing';end if;
 if not exists(select 1 from book_review_progress('10000000-0000-4000-8000-000000000011') where reviewer_count=1 and changes_requested) then raise exception 'current review status missing';end if;
 if not exists(select 1 from contributor_profiles where user_id=auth.uid() and photo_base64 is not null) then raise exception 'photo missing';end if;
 begin perform add_chapter_review('10000000-0000-4000-8000-000000000011','20000000-0000-4000-8000-000000000012',1,'reviewed',null);raise exception 'cross book review succeeded'; exception when insufficient_privilege then null;end;
 begin perform add_chapter_review('10000000-0000-4000-8000-000000000011','20000000-0000-4000-8000-000000000011',2,'reviewed',null);raise exception 'incorrect revision review succeeded'; exception when serialization_failure then null;end;
 begin perform save_manuscript_node('20000000-0000-4000-8000-000000000011',1,'{}','[]');raise exception 'reviewer edited chapter';exception when insufficient_privilege then null;end;
 begin perform set_book_reviewer('10000000-0000-4000-8000-000000000011','00000000-0000-4000-8000-000000000013',true);raise exception 'reviewer granted membership';exception when insufficient_privilege then null;end;
 begin update contributor_profiles set display_name='changed';raise exception 'direct profile write succeeded';exception when insufficient_privilege then null;end;
 begin update chapter_reviews set decision='reviewed';raise exception 'review history changed';exception when insufficient_privilege then null;end;
 begin update book_memberships set role='owner';raise exception 'direct role escalation succeeded';exception when insufficient_privilege then null;end;
end$$;
set local request.jwt.claim.sub='00000000-0000-4000-8000-000000000013';
do $$begin
 if exists(select 1 from books) or exists(select 1 from contributor_profiles) or exists(select 1 from chapter_reviews) or exists(select 1 from manuscript_revisions) then raise exception 'outsider saw book data';end if;
 begin perform save_contributor_profile('10000000-0000-4000-8000-000000000011','Outsider',null,null,null,null,false);raise exception 'outsider profile write succeeded'; exception when insufficient_privilege then null;end;
end$$;
set local request.jwt.claim.sub='00000000-0000-4000-8000-000000000011';
select edit_manuscript_structure('20000000-0000-4000-8000-000000000011',1,'New chapter title','chapter',0);
do $$begin
 if exists(select 1 from book_review_progress('10000000-0000-4000-8000-000000000011')) then raise exception 'old review counted against new manuscript version';end if;
 if not exists(select 1 from contributor_profiles where display_name='Sample Reviewer') then raise exception 'owner could not see contributor profile';end if;
 if not exists(select 1 from chapter_reviews where node_version=1) or (select count(*) from manuscript_revisions where node_id='20000000-0000-4000-8000-000000000011')<>2 then raise exception 'previous review or revision lost';end if;
end$$;
select set_book_reviewer('10000000-0000-4000-8000-000000000011','00000000-0000-4000-8000-000000000012',false);
set local request.jwt.claim.sub='00000000-0000-4000-8000-000000000012';
do $$begin
 if exists(select 1 from books) or exists(select 1 from contributor_profiles) or exists(select 1 from chapter_reviews) then raise exception 'revoked reviewer retained access';end if;
 begin perform add_chapter_review('10000000-0000-4000-8000-000000000011','20000000-0000-4000-8000-000000000011',2,'reviewed',null);raise exception 'revoked reviewer wrote review';exception when insufficient_privilege then null;end;
end$$;
rollback;
\echo 'Collaboration database tests passed'
