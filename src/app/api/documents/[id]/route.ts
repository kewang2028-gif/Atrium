import { getSession } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/**
 * Sends a signed-in user to a stored document. The document row is read as
 * that user, so Row Level Security decides access (documents.read for the
 * document's property); storage policies check the same permission again when
 * the download link is created. The file itself is served by Supabase Storage
 * through a link that expires after 60 seconds, so it never passes through the
 * app server (hosting platforms cap response size; Vercel: 4.5 MB).
 * A 404 does not reveal whether a file exists.
 */
const LINK_SECONDS = 60;

export async function GET(_request: Request, ctx: RouteContext<"/api/documents/[id]">) {
  const { id } = await ctx.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new Response("Not found", { status: 404 });
  const session = await getSession();
  if (!session?.active) return new Response("Not found", { status: 404 });
  const supabase = await createSupabaseServerClient();
  if (!supabase) return new Response("Not found", { status: 404 });

  const { data: doc } = await supabase
    .from("documents")
    .select("storage_bucket, storage_path, file_name, mime_type")
    .eq("id", id)
    .eq("organization_id", session.active.organization.id)
    .maybeSingle();
  if (!doc) return new Response("Not found", { status: 404 });

  const name = String(doc.file_name).replace(/[^\w.\- ()]+/g, "_");
  const { data, error } = await supabase.storage
    .from(String(doc.storage_bucket))
    .createSignedUrl(String(doc.storage_path), LINK_SECONDS, { download: name });
  if (error || !data?.signedUrl) return new Response("Not found", { status: 404 });

  return new Response(null, {
    status: 303,
    headers: { Location: data.signedUrl, "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer" },
  });
}
