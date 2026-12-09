"use client";

import { useActionState } from "react";
import { manageReviewer, postReview, saveProfile } from "./actions";
import type { ActionState } from "./schemas";

const initial: ActionState = { message: "", failed: false };

function Notice({ state }: { state: ActionState }) {
  return state.message ? (
    <p
      role={state.failed ? "alert" : "status"}
      className="collaboration-notice"
    >
      {state.message}
    </p>
  ) : null;
}

export function ProfileForm({
  bookId,
  profile,
}: {
  bookId: string;
  profile:
    | {
        display_name: string;
        credentials: string | null;
        bio: string | null;
        has_photo: boolean;
      }
    | undefined;
}) {
  const [state, action, pending] = useActionState(
    saveProfile.bind(null, bookId),
    initial,
  );
  return (
    <form className="collaboration-form" action={action}>
      <label>
        Display name
        <input
          name="name"
          required
          maxLength={100}
          defaultValue={profile?.display_name}
        />
      </label>
      <label>
        Credentials
        <input
          name="credentials"
          maxLength={160}
          defaultValue={profile?.credentials ?? ""}
          placeholder="e.g. MD, NRP, FP-C"
        />
      </label>
      <label>
        Short bio
        <textarea
          name="bio"
          maxLength={1600}
          rows={4}
          defaultValue={profile?.bio ?? ""}
        />
      </label>
      <label>
        Photo (PNG or JPEG, up to 256 KB)
        <input type="file" name="photo" accept="image/jpeg,image/png" />
      </label>
      {profile?.has_photo && (
        <label className="collaboration-checkbox">
          <input type="checkbox" name="removePhoto" /> Remove existing photo
        </label>
      )}
      <button type="submit" className="button primary" disabled={pending}>
        Save my contributor profile
      </button>
      <Notice state={state} />
    </form>
  );
}

export function ReviewForm({
  bookId,
  nodeId,
  version,
}: {
  bookId: string;
  nodeId: string;
  version: number;
}) {
  const [state, action, pending] = useActionState(
    postReview.bind(null, bookId, nodeId, version),
    initial,
  );
  return (
    <form className="collaboration-form" action={action}>
      <label>
        Review decision
        <select required name="decision" defaultValue="">
          <option value="" disabled>
            Select a decision
          </option>
          <option value="reviewed">Reviewed</option>
          <option value="changes_requested">Changes requested</option>
        </select>
      </label>
      <label>
        Review notes
        <textarea
          name="note"
          rows={4}
          maxLength={4000}
          placeholder="Identify the section, issue, and suggested change."
        />
      </label>
      <button type="submit" className="button primary" disabled={pending}>
        Submit review for version {version}
      </button>
      <Notice state={state} />
    </form>
  );
}

export function ReviewerForm({
  bookId,
  revokeUserId = null,
}: {
  bookId: string;
  revokeUserId?: string | null;
}) {
  const [state, action, pending] = useActionState(
    manageReviewer.bind(null, bookId, revokeUserId),
    initial,
  );
  return (
    <form className="collaboration-form" action={action}>
      {revokeUserId ? (
        <label className="collaboration-checkbox">
          <input type="checkbox" name="confirm" required /> Remove book access
          and delete this book profile. Keep prior reviews.
        </label>
      ) : (
        <label>
          Existing AuthorHub account ID
          <input
            name="accountId"
            required
            maxLength={36}
            autoCapitalize="none"
            spellCheck={false}
          />
        </label>
      )}
      <button className="button" type="submit" disabled={pending}>
        {revokeUserId ? "Revoke reviewer access" : "Give reviewer access"}
      </button>
      <Notice state={state} />
    </form>
  );
}
