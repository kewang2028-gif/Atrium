"use client";

import { KeyRound, Loader2, LogOut } from "lucide-react";
import { useActionState, useRef, useEffect } from "react";
import { FormMessage, PasswordField } from "@/components/auth/password-fields";
import { Button } from "@/components/ui/button";
import { changePassword, signOutEverywhere, type PasswordState } from "@/lib/auth/actions";
import { PASSWORD_RULES } from "@/lib/auth/password";

const initial: PasswordState = { ok: false, message: null };

/** Change password (re-checks the current one) and sign out of every device. */
export function AccountSecurity({ email }: { email: string }) {
  const [state, action, pending] = useActionState(changePassword, initial);
  const formRef = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state.ok) formRef.current?.reset();
  }, [state]);

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
      <form ref={formRef} action={action} className="space-y-3" noValidate aria-label="Change password">
        {/* Lets password managers attach the new password to the right account. */}
        <input type="text" name="username" autoComplete="username" value={email} readOnly hidden />
        <PasswordField name="current" label="Current password" autoComplete="current-password" error={state.fieldErrors?.current} />
        <PasswordField name="password" label="New password" autoComplete="new-password" hint={PASSWORD_RULES} error={state.fieldErrors?.password} />
        <PasswordField name="confirm" label="Confirm new password" autoComplete="new-password" error={state.fieldErrors?.confirm} />
        <FormMessage ok={state.ok} message={state.message} />
        <Button type="submit" size="sm" disabled={pending}>
          {pending ? <Loader2 className="animate-spin" aria-hidden /> : <KeyRound aria-hidden />}
          {pending ? "Saving…" : "Change password"}
        </Button>
      </form>
      <div className="space-y-3 text-[13px]">
        <h3 className="font-semibold text-navy-900">Sessions</h3>
        <p className="text-muted-foreground">
          Sessions refresh automatically while you work. Signing out everywhere revokes every session of this account,
          including this one, on all browsers and devices.
        </p>
        <form action={signOutEverywhere}>
          <Button type="submit" variant="outline" size="sm"><LogOut aria-hidden /> Sign out everywhere</Button>
        </form>
      </div>
    </div>
  );
}
