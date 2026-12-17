"use client";

import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

/** A labelled password input with its field error, linked for screen readers. */
export function PasswordField({
  name, label, autoComplete, error, hint,
}: {
  name: string;
  label: string;
  autoComplete: "current-password" | "new-password";
  error?: string;
  hint?: string;
}) {
  const id = `pw-${name}`;
  const describedBy = [hint ? `${id}-hint` : null, error ? `${id}-error` : null].filter(Boolean).join(" ") || undefined;
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id} name={name} type="password" autoComplete={autoComplete} required
        aria-invalid={error ? true : undefined} aria-describedby={describedBy}
      />
      {hint ? <p id={`${id}-hint`} className="text-[11.5px] text-muted-foreground">{hint}</p> : null}
      {error ? <p id={`${id}-error`} className="text-[12px] text-danger">{error}</p> : null}
    </div>
  );
}

/** Success or error message for an auth form. */
export function FormMessage({ ok, message }: { ok: boolean; message: string | null }) {
  if (!message) return null;
  return ok ? (
    <p role="status" className="rounded-lg bg-success-soft px-3 py-2 text-[13px] text-success">{message}</p>
  ) : (
    <p role="alert" className="rounded-lg bg-danger-soft px-3 py-2 text-[13px] text-danger">{message}</p>
  );
}
