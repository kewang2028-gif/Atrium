import { DatabaseZap } from "lucide-react";

/**
 * Shown instead of the application when no Supabase project is configured.
 * Every module reads and writes the database, so nothing else can render.
 */
export function SetupRequired() {
  return (
    <div className="mx-auto flex min-h-dvh max-w-xl items-center px-4">
      <div className="surface w-full space-y-4 p-6">
        <div className="flex items-center gap-3">
          <div className="flex size-10 items-center justify-center rounded-full bg-navy-50 text-navy-700">
            <DatabaseZap className="size-5" aria-hidden />
          </div>
          <div>
            <h1 className="text-lg font-semibold text-navy-900">Connect a Supabase project</h1>
            <p className="text-[13px] text-muted-foreground">The platform stores every record in Supabase (PostgreSQL).</p>
          </div>
        </div>
        <ol className="list-decimal space-y-2 pl-5 text-[13.5px] text-navy-800">
          <li>
            Start the local stack with <code className="rounded bg-muted px-1 font-mono text-[12px]">npx supabase start</code>, or create a hosted project.
          </li>
          <li>
            Copy <code className="rounded bg-muted px-1 font-mono text-[12px]">.env.example</code> to{" "}
            <code className="rounded bg-muted px-1 font-mono text-[12px]">.env.local</code> and fill in the project URL and publishable key.
          </li>
          <li>Restart the development server.</li>
        </ol>
        <p className="text-[12.5px] text-muted-foreground">See README.md for the full setup, including the fictional sample organization.</p>
      </div>
    </div>
  );
}
