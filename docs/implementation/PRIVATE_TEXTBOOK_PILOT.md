# Private textbook collaboration pilot

Open a book and choose **Team & review**. A book owner can add or remove an existing AuthorHub account as a reviewer with the exact ID shown in that account's Account settings. No email is sent. The grant is for one book and does not grant workspace access. Existing author and editor roles are unchanged; the pilot UI does not grant them. Reviewers read, compare saved versions, and record feedback without editing or restoring the manuscript.

For an active chapter the team can see whether the current saved revision is awaiting review, reviewed, or has changes requested. Each review records the reviewer, time, exact revision and note. A subsequent edit or restoration starts a new review cycle but leaves earlier entries in the chapter's history. A reviewer can record a new decision to supersede their old one for the same revision. The page shows the most recent 50 entries; the database retains the prior records. A review is not clinical validation or publication approval.

Contributors manage their own name, credentials, bio, and optional PNG/JPEG photo (up to 256 KB). The profile is book-scoped and visible to its current team, not copied to a publication export. Revoking a pilot reviewer's access removes that book profile/photo and preserves the editorial record. The user may remove their photo without revoking access. Share no real manuscript until hosted account, access and restore acceptance pass.

## Hosted pilot acceptance (synthetic data)

- Owner creates a book and revision; a signed-in outsider cannot see the draft, review, profile or photo.
- Owner adds an already signed-in reviewer by exact account ID. Reviewer sees the intended book only and can compare, not restore or edit. Reviewer can save their own book profile and upload then remove a photo; its route rejects nonmembers and signed-out visitors.
- Reviewer requests changes on the current revision; the owner sees the author, note, timestamp and version. Editing or restoring preserves earlier versions and resets the current status. Direct or stale submissions do not bypass either check.
- Revoking a reviewer immediately denies future requests; earlier editorial history remains visible to the owner. Existing publication exports, account deletion, and old workspace permissions still behave as before.
- Before real use, confirm owner email delivery, account recovery, private rendering/storage access, and backup/restore in the deployed environment. This pilot does not provide public invitations, real-time co-editing, tracked text replacements, signed contributor credits, or editorial/clinical sign-off.

Run the normal database suite plus browser acceptance against a disposable hosted-style Supabase setup. Current schema and implemented behavior are not evidence of a deployed pilot.
