# Preflight for an existing Supabase project

The normal deployment guide assumes a fresh project. Reusing an existing
project is not authorization to replace its other application, reuse its users
or secrets, or change its project-wide Auth configuration. Use only synthetic
test content until the shared boundary has been explicitly accepted and verified.

## Before any hosted migration

1. Pin the AuthorHub source revision and backend project. Record the current
   database server version and the provider's existing migration ledger. Record
   existing public relations, types, function signatures, grants, RLS and
   policies, plus user-trigger names and Storage bucket names and policies.
   Inventory dependency and automation metadata without dumping application
   records or credentials.
2. Compare the full AuthorHub migration chain against that inventory.
   `CREATE OR REPLACE` is a collision if it would replace an existing
   application object. Also inspect extension ownership, the shared
   `auth.users` trigger namespace, bucket names, and legacy Storage RLS.
   Never reset or drop another application's objects or rewrite its migration
   history. Do not run an AuthorHub-only CLI push against a different ledger.
3. Verify that the project's application backup can be recovered. Recreate the
   existing non-sensitive schema in an isolated PostgreSQL/Supabase environment,
   apply the exact proposed changes in order, and verify pre-existing relation,
   data-seed, function, trigger, grants and policy fingerprints are unchanged.
   Test Owner, Reviewer, Outsider and signed-out journeys with synthetic
   inputs. Keep independent pre/post inventory, exact migration bytes and
   rollback/disable routing available to the operator.
4. Establish one reviewable append-only deployment sequence that preserves both
   histories. Existing projects may have recorded versions newer than some
   AuthorHub prerequisites. Use a reviewed combined migration manifest and
   provider dry run proving only pending AuthorHub objects are applied in
   dependency order, or explicitly version a target-bound installation package.
   Abort on an unexpected existing object, changed target, changed ledger or
   partial application; do not mark any unapplied version as applied.

## Shared Auth, Storage and privileged credentials

- A Supabase project is a trust boundary. The AuthorHub data grants migration
  removes inherited direct `anon` and `service_role` access from the named
  AuthorHub tables/functions; the account cleanup worker retains access only
  to its own task columns. That does **not** isolate project-wide Auth admin,
  JWT signing, Storage admin, backups or provider-level PostgreSQL credentials.
  Inventory and verify the custody and remaining dependency of every elevated
  legacy credential. Do not rotate/revoke a key or expose private manuscripts
  while its dependency and authorized audience are unknown.
- Auth callback allowlists, Site URL, email settings, password policy, rate
  limits and user lifecycle are project-wide. Preserve existing clients and test
  both applications' allowed URLs. The AuthorHub signup trigger currently
  provisions a workspace for any new project Auth identity, and the account
  lifecycle Edge Function can delete that project identity. Reuse only under a
  verified exclusive Auth plan, or first scope both behaviors to a separately
  verified AuthorHub admission. Do not deploy the lifecycle function to a
  shared identity pool unchanged.
- Confirm API grants and RLS with actual PostgREST caller tokens and direct
  Storage routes separately. Verify denial for unrelated users and that the
  earlier application's documented API operations still work unchanged.
  Use an authenticated synthetic pilot before any real contributor, copied
  manuscript, stored photo or external invitation.

## Hosted acceptance and rollback

Confirm pinned Preview/Production app and backend pairing before proceeding.
Test sign-in, privacy, versioned review, private image handling, publishing
exports and recovery on disposable data. Existing signed or downloaded artifacts
must be treated according to their normal expiry/retention; rollback by reverting
application exposure first, not by dropping tables or records. The existing
export bucket caps individual files at 50 MB; a real image-heavy book exceeding
the accepted limit remains a separate release gate, not a migration carryover.
