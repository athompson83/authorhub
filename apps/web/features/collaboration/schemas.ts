import { z } from "zod";

export const accountId = z.uuid();
export const decisions = ["reviewed", "changes_requested"] as const;
export type ReviewDecision = (typeof decisions)[number];
export const reviewInput = z
  .object({
    bookId: accountId,
    nodeId: accountId,
    version: z.coerce.number().int().positive(),
    decision: z.enum(decisions),
    note: z.string().trim().max(4000),
  })
  .refine(
    (input) => input.decision !== "changes_requested" || input.note.length > 0,
  );

export const profileTextInput = z.object({
  bookId: accountId,
  name: z.string().trim().min(1).max(100),
  credentials: z.string().trim().max(160),
  bio: z.string().trim().max(1600),
});

export const PHOTO_MAX = 256 * 1024;
export const PHOTO_TYPES = ["image/jpeg", "image/png"] as const;

export type ActionState = { message: string; failed: boolean };

export function formatDecision(decision: ReviewDecision) {
  return decision === "changes_requested" ? "Changes requested" : "Reviewed";
}
