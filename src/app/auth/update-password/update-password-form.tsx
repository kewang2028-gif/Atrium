"use client";

import { KeyRound, Loader2 } from "lucide-react";
import { useActionState } from "react";
import { FormMessage, PasswordField } from "@/components/auth/password-fields";
import { Button } from "@/components/ui/button";
import { completePasswordReset, type PasswordState } from "@/lib/auth/actions";
import { PASSWORD_RULES } from "@/lib/auth/password";

const initial: PasswordState = { ok: false, message: null };

export function UpdatePasswordForm() {
  const [state, action, pending] = useActionState(completePasswordReset, initial);
  return (
    <form action={action} className="space-y-4" noValidate>
      <PasswordField name="password" label="New password" autoComplete="new-password" hint={PASSWORD_RULES} error={state.fieldErrors?.password} />
      <PasswordField name="confirm" label="Confirm new password" autoComplete="new-password" error={state.fieldErrors?.confirm} />
      <FormMessage ok={state.ok} message={state.message} />
      <Button type="submit" className="w-full" disabled={pending}>
        {pending ? <Loader2 className="animate-spin" aria-hidden /> : <KeyRound aria-hidden />}
        {pending ? "Saving…" : "Save new password"}
      </Button>
    </form>
  );
}
