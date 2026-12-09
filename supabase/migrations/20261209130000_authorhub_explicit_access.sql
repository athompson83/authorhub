begin;
-- Scope direct Data API access on these AuthorHub-owned objects only. Older
-- Supabase projects may auto-grant new public objects to every API role.
revoke all on
  public.profiles, public.organizations, public.organization_memberships,
  public.books, public.book_memberships, public.manuscript_nodes, public.manuscript_blocks,
  public.manuscript_snapshots, public.jobs, public.manuscript_revisions, public.editions,
  public.publication_releases, public.publication_export_jobs, public.edition_files,
  public.book_assets, public.book_sources, public.manuscript_citations,
  public.book_deletion_tasks, public.contributor_profiles, public.chapter_reviews
from public, anon, service_role;
grant select (id,book_id,requested_by,completed_at), update (completed_at)
on public.book_deletion_tasks to service_role;

revoke truncate, references, trigger on
  public.profiles, public.organizations, public.organization_memberships,
  public.books, public.book_memberships, public.manuscript_nodes, public.manuscript_blocks,
  public.manuscript_snapshots, public.jobs, public.manuscript_revisions, public.editions,
  public.publication_releases, public.publication_export_jobs, public.edition_files,
  public.book_assets, public.book_sources, public.manuscript_citations,
  public.book_deletion_tasks, public.contributor_profiles, public.chapter_reviews
from authenticated;

-- Explicitly grant the existing browser API's minimum operations. None of
-- these grants substitutes for the table policies or version-checked RPCs.
grant select, update (display_name) on public.profiles to authenticated;
grant select, update (name) on public.organizations to authenticated;
grant select, insert, update, delete on public.organization_memberships to authenticated;
grant select, insert on public.books to authenticated;
grant select on public.book_memberships, public.manuscript_nodes, public.manuscript_blocks,
  public.manuscript_snapshots to authenticated;
grant select, insert on public.jobs to authenticated;

-- Trigger/RLS helpers and application RPCs are within the AuthorHub boundary;
-- hosted service credentials are not an application login.
revoke all on function
  public.set_updated_at(),
  public.bootstrap_authorhub_user(),
  public.is_organization_member(uuid),
  public.is_organization_admin(uuid),
  public.is_organization_owner(uuid),
  public.has_book_access(uuid),
  public.can_write_book(uuid),
  public.is_book_owner(uuid),
  public.seed_book_owner(),
  public.prevent_book_organization_change(),
  public.prevent_node_book_change(),
  public.protect_last_organization_owner(),
  public.protect_last_book_owner(),
  public.stamp_manuscript_node_updater(),
  public.prevent_manuscript_tree_cycle(),
  public.save_manuscript_node(uuid,bigint,jsonb,jsonb),
  public.record_manuscript_revision(),
  public.stamp_edition_version(),
  public.freeze_publication(uuid,text),
  public.snapshot_chapter(uuid,text),
  public.edit_manuscript_structure(uuid,bigint,text,public.manuscript_node_kind,integer),
  public.request_publication_export(uuid,text),
  public.claim_publication_export(uuid),
  public.finish_publication_export(uuid,uuid,text,text,bigint,text),
  public.fail_publication_export(uuid,uuid,text),
  public.check_node_asset_refs(),
  public.check_edition_asset_refs(),
  public.source_version_guard(),
  public.index_manuscript_citations(),
  public.request_book_deletion(uuid,text),
  public.prepare_account_deletion(text),
  public.set_book_reviewer(uuid,uuid,boolean),
  public.save_contributor_profile(uuid,text,text,text,text,text,boolean),
  public.add_chapter_review(uuid,uuid,bigint,text,text),
  public.book_review_progress(uuid)
from public, anon, service_role;

grant execute on function public.is_organization_member(uuid), public.is_organization_admin(uuid),
  public.is_organization_owner(uuid), public.has_book_access(uuid), public.can_write_book(uuid),
  public.is_book_owner(uuid) to authenticated;
notify pgrst,'reload schema';
commit;
