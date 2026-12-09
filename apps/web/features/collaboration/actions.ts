"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import {
  accountId,
  PHOTO_MAX,
  PHOTO_TYPES,
  profileTextInput,
  reviewInput,
  type ActionState,
} from "./schemas";

const issue = (message: string): ActionState => ({ message, failed: true });
const done = (bookId: string, message: string): ActionState => {
  revalidatePath(`/books/${bookId}/team`);
  return { message, failed: false };
};

export async function saveProfile(
  bookId: string,
  _state: ActionState,
  form: FormData,
): Promise<ActionState> {
  const result = profileTextInput.safeParse({
    bookId,
    name: form.get("name"),
    credentials: form.get("credentials") ?? "",
    bio: form.get("bio") ?? "",
  });
  if (!result.success)
    return issue("Enter a valid name, credentials, and bio.");
  const photo = form.get("photo");
  const newPhoto = photo instanceof File && photo.size > 0 ? photo : null;
  const remove = form.get("removePhoto") === "on";
  if (
    newPhoto &&
    (remove ||
      newPhoto.size > PHOTO_MAX ||
      !PHOTO_TYPES.some((mime) => mime === newPhoto.type))
  ) {
    return issue(
      "Choose one PNG or JPEG up to 256 KB, or remove the current photo.",
    );
  }

  const { name, credentials, bio } = result.data;
  const db = await createClient();
  const { error } = await db.rpc("save_contributor_profile", {
    p_book_id: bookId,
    p_display_name: name,
    p_credentials: credentials || null,
    p_bio: bio || null,
    p_photo_mime: newPhoto?.type ?? null,
    p_photo_base64: newPhoto
      ? Buffer.from(await newPhoto.arrayBuffer()).toString("base64")
      : null,
    p_remove_photo: remove,
  });
  return error
    ? issue("Profile was not saved. Check your book access and image format.")
    : done(bookId, "Contributor profile saved.");
}

export async function postReview(
  bookId: string,
  nodeId: string,
  version: number,
  _state: ActionState,
  form: FormData,
): Promise<ActionState> {
  const result = reviewInput.safeParse({
    bookId,
    nodeId,
    version,
    decision: form.get("decision"),
    note: form.get("note") ?? "",
  });
  if (!result.success)
    return issue("Select a decision. Include a note when requesting changes.");
  const db = await createClient();
  const { error } = await db.rpc("add_chapter_review", {
    p_book_id: bookId,
    p_node_id: nodeId,
    p_node_version: version,
    p_decision: result.data.decision,
    p_note: result.data.note || null,
  });
  if (error?.code === "40001") {
    revalidatePath(`/books/${bookId}/team`);
    return issue(
      "This chapter changed. Open the current revision and review it before submitting again.",
    );
  }
  return error
    ? issue("Review was not posted. Check your book access and try again.")
    : done(bookId, `Review recorded for version ${version}.`);
}

export async function manageReviewer(
  bookId: string,
  revokeUserId: string | null,
  _state: ActionState,
  form: FormData,
): Promise<ActionState> {
  const target = accountId.safeParse(
    revokeUserId ?? String(form.get("accountId") ?? "").trim(),
  );
  if (!accountId.safeParse(bookId).success || !target.success)
    return issue("Enter a valid AuthorHub account ID.");
  if (revokeUserId && form.get("confirm") !== "on")
    return issue("Confirm removal before revoking access.");
  const db = await createClient();
  const { error } = await db.rpc("set_book_reviewer", {
    p_book_id: bookId,
    p_user_id: target.data,
    p_enabled: revokeUserId === null,
  });
  return error
    ? issue(
        "Access was not changed. Verify the person’s account ID and your book-owner role.",
      )
    : done(
        bookId,
        revokeUserId
          ? "Reviewer access removed. Review history was retained."
          : "Reviewer access added.",
      );
}
