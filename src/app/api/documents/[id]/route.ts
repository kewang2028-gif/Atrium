import { getSession } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/**
 * Streams a stored document to a signed-in user. The document row is read as
 * that user, so Row Level Security decides access (documents.read in the
 * document's organization); storage policies check the same permission again
 * when the file is downloaded. A 404 does not reveal whether a file exists.
 */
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

  const { data: blob, error } = await supabase.storage.from(String(doc.storage_bucket)).download(String(doc.storage_path));
  if (error || !blob) return new Response("Not found", { status: 404 });

  const name = String(doc.file_name).replace(/[^\w.\- ()]+/g, "_");
  return new Response(blob.stream(), {
    headers: {
      "Content-Type": String(doc.mime_type || "application/octet-stream"),
      "Content-Disposition": `attachment; filename="${name}"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
