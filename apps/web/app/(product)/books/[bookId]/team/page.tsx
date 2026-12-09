import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import {
  getBookWorkspace,
  listManuscriptOutline,
} from "@/features/manuscript/repository";
import {
  accountId,
  formatDecision,
  type ReviewDecision,
} from "@/features/collaboration/schemas";
import {
  ProfileForm,
  ReviewForm,
  ReviewerForm,
} from "@/features/collaboration/forms";

const when = new Intl.DateTimeFormat("en-US", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "UTC",
});

export default async function BookTeamPage({
  params,
  searchParams,
}: {
  params: Promise<{ bookId: string }>;
  searchParams: Promise<{ chapter?: string }>;
}) {
  const [{ bookId }, { chapter }] = await Promise.all([params, searchParams]);
  if (!accountId.safeParse(bookId).success) notFound();
  const db = await createClient();
  const {
    data: { user },
  } = await db.auth.getUser();
  if (!user) notFound();
  const { data: myMembership, error: membershipError } = await db
    .from("book_memberships")
    .select("role")
    .eq("book_id", bookId)
    .eq("user_id", user.id)
    .maybeSingle();
  if (membershipError) throw new Error("Book membership could not be loaded.");
  if (!myMembership) notFound();

  const [book, nodes, roster, profiles, progress] = await Promise.all([
    getBookWorkspace(db, bookId),
    listManuscriptOutline(db, bookId),
    db
      .from("book_memberships")
      .select("user_id,role,book_only_reviewer")
      .eq("book_id", bookId)
      .order("created_at"),
    db
      .from("contributor_profiles")
      .select("user_id,display_name,credentials,bio,has_photo")
      .eq("book_id", bookId),
    db.rpc("book_review_progress", { p_book_id: bookId }),
  ]);
  if (roster.error || profiles.error || progress.error)
    throw new Error("The book team could not be loaded.");
  const chapters = nodes.filter((n) => n.kind === "chapter"),
    selected = chapters.find((n) => n.id === chapter) ?? chapters[0],
    members = new Map(
      (profiles.data ?? []).map((profile) => [profile.user_id, profile]),
    ),
    statuses = new Map<
      string,
      { node_id: string; reviewer_count: number; changes_requested: boolean }
    >(
      (progress.data ?? []).map(
        (row: {
          node_id: string;
          reviewer_count: number;
          changes_requested: boolean;
        }) => [row.node_id, row],
      ),
    );
  const events = selected
    ? await db
        .from("chapter_reviews")
        .select("id,author_id,node_version,decision,note,created_at")
        .eq("book_id", bookId)
        .eq("node_id", selected.id)
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .limit(50)
    : { data: [], error: null };
  if (events.error) throw new Error("Review history could not be loaded.");
  const current = statuses.get(selected?.id ?? "");
  const canReview = ["owner", "author", "editor", "reviewer"].includes(
    myMembership.role,
  );

  return (
    <section className="collaboration-page">
      <Link href={`/books/${bookId}`}>Back to manuscript</Link>
      <h1>Textbook team</h1>
      <p className="muted">{book.title}</p>
      <div className="collaboration-grid">
        <section className="card collaboration-card">
          <h2>Chapter review</h2>
          <p>
            Track feedback against the exact saved version. A new save starts a
            fresh review; older notes stay in history.
          </p>
          <nav
            aria-label="Chapter review status"
            className="collaboration-chapters"
          >
            {chapters.map((node) => {
              const status = statuses.get(node.id);
              return (
                <Link
                  key={node.id}
                  href={`/books/${bookId}/team?chapter=${node.id}`}
                  aria-current={selected?.id === node.id ? "page" : undefined}
                >
                  <strong>{node.title}</strong>
                  <span>
                    {status?.changes_requested
                      ? "Changes requested"
                      : status
                        ? "Reviewed"
                        : "Awaiting review"}
                  </span>
                </Link>
              );
            })}
          </nav>
          {selected ? (
            <>
              <h3>{selected.title}</h3>
              <p className="muted">
                Version {selected.contentVersion} ·{" "}
                {current?.reviewer_count ?? 0} reviewer(s) on this version
              </p>
              <Link
                className="button"
                href={`/books/${bookId}?node=${selected.id}`}
              >
                Open chapter
              </Link>
              {canReview && (
                <ReviewForm
                  key={selected.id}
                  bookId={bookId}
                  nodeId={selected.id}
                  version={selected.contentVersion}
                />
              )}
              <h3>Recent reviews</h3>
              <p className="muted">
                Editorial feedback only. It is not clinical or publication
                sign-off.
              </p>
              {events.data?.length ? (
                <ol className="collaboration-timeline">
                  {events.data.map((event) => (
                    <li key={event.id}>
                      <strong>
                        {formatDecision(event.decision as ReviewDecision)}
                      </strong>{" "}
                      · version {event.node_version}
                      <div>
                        <small>
                          {members.get(event.author_id)?.display_name ??
                            (roster.data?.some(
                              (m) => m.user_id === event.author_id,
                            )
                              ? "Contributor"
                              : "Former contributor")}{" "}
                          · {when.format(new Date(event.created_at))} UTC
                        </small>
                      </div>
                      {event.note && <p>{event.note}</p>}
                    </li>
                  ))}
                </ol>
              ) : (
                <p>No feedback yet.</p>
              )}
            </>
          ) : (
            <p>Add a chapter to the manuscript to start reviewing.</p>
          )}
        </section>

        <aside className="collaboration-side">
          <section className="card collaboration-card">
            <h2>Contributors</h2>
            <ul className="collaboration-roster">
              {roster.data?.map((member) => {
                const profile = members.get(member.user_id);
                return (
                  <li key={member.user_id}>
                    {profile?.has_photo && (
                      <Image
                        unoptimized
                        width={52}
                        height={52}
                        alt=""
                        className="collaboration-photo"
                        src={`/api/books/${bookId}/contributors/${member.user_id}/photo`}
                      />
                    )}
                    <strong>
                      {profile?.display_name ??
                        (member.user_id === user.id ? "You" : "Contributor")}
                    </strong>{" "}
                    <small>{member.role}</small>
                    {profile?.credentials && <p>{profile.credentials}</p>}
                    {profile?.bio && <p>{profile.bio}</p>}
                    {myMembership.role === "owner" &&
                      member.book_only_reviewer && (
                        <details>
                          <summary>Manage access</summary>
                          <ReviewerForm
                            bookId={bookId}
                            revokeUserId={member.user_id}
                          />
                        </details>
                      )}
                  </li>
                );
              })}
            </ul>
            {myMembership.role === "owner" && (
              <>
                <h3>Add a reviewer</h3>
                <p>
                  Ask the person for the ID in their AuthorHub Account settings.
                  Adding it gives them access to this book only, without sending
                  an email.
                </p>
                <ReviewerForm bookId={bookId} />
              </>
            )}
          </section>
          <section className="card collaboration-card">
            <h2>My contributor profile</h2>
            <p>
              Your book team can see these details. They are not added to
              exports automatically.
            </p>
            <ProfileForm bookId={bookId} profile={members.get(user.id)} />
          </section>
        </aside>
      </div>
    </section>
  );
}
