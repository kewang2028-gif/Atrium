"use client";

import { Loader2 } from "lucide-react";
import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { createOrganization, type CreateOrgState } from "./actions";

export function CreateOrganizationForm() {
  const [state, action, pending] = useActionState(createOrganization, { message: null } as CreateOrgState);
  return (
    <form action={action} className="space-y-4" noValidate>
      <div className="space-y-1.5">
        <Label htmlFor="name">Organization name</Label>
        <Input
          id="name" name="name" required maxLength={160} defaultValue={state.values?.name}
          aria-invalid={Boolean(state.fieldErrors?.name)} aria-describedby={state.fieldErrors?.name ? "name-error" : undefined}
        />
        {state.fieldErrors?.name ? <p id="name-error" className="text-[12px] text-danger">{state.fieldErrors.name}</p> : null}
        <p className="text-[12px] text-muted-foreground">A standard chart of accounts is created with it; you can edit it later.</p>
      </div>
      {state.message ? <p role="alert" className="rounded-lg bg-danger-soft px-3 py-2 text-[13px] text-danger">{state.message}</p> : null}
      <Button type="submit" disabled={pending} className="w-full">
        {pending ? <Loader2 className="animate-spin" aria-hidden /> : null}
        Create organization
      </Button>
    </form>
  );
}
