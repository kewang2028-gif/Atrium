import { type NextRequest, NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/** Only same-site relative paths are accepted as a destination. */
function safeNext(next: string | null): string {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) return "/";
  return next;
}

/**
 * Landing point for links in Supabase Auth emails (password reset). The
 * one-time code is exchanged for a session (PKCE: the verifier cookie set when
 * the link was requested must be present), then the user continues to `next`.
 */
export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const code = searchParams.get("code");
  const next = safeNext(searchParams.get("next"));
  const failed = new URL("/login/forgot?link=expired", request.nextUrl.origin);

  if (!code) return NextResponse.redirect(failed);
  const supabase = await createSupabaseServerClient();
  if (!supabase) return NextResponse.redirect(failed);
  const { error } = await supabase.auth.exchangeCodeForSession(code);
  if (error) return NextResponse.redirect(failed);
  return NextResponse.redirect(new URL(next, request.nextUrl.origin));
}
