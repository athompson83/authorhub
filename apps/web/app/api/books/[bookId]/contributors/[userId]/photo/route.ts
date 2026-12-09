import { createClient } from "@/lib/supabase/server";
import { accountId, PHOTO_TYPES } from "@/features/collaboration/schemas";

const denied = () =>
  new Response(null, {
    status: 404,
    headers: { "Cache-Control": "private, no-store" },
  });

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ bookId: string; userId: string }> },
) {
  const { bookId, userId } = await params;
  if (
    !accountId.safeParse(bookId).success ||
    !accountId.safeParse(userId).success
  )
    return denied();
  const db = await createClient();
  const {
    data: { user },
  } = await db.auth.getUser();
  if (!user) return denied();
  const { data, error } = await db
    .from("contributor_profiles")
    .select("photo_mime,photo_base64")
    .eq("book_id", bookId)
    .eq("user_id", userId)
    .maybeSingle();
  if (
    error ||
    !data?.photo_base64 ||
    !PHOTO_TYPES.some((mime) => mime === data.photo_mime)
  )
    return denied();
  return new Response(
    new Uint8Array(Buffer.from(data.photo_base64, "base64")),
    {
      headers: {
        "Content-Type": data.photo_mime,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    },
  );
}
