"use client";

import { AlertTriangle, CheckCircle2, Loader2, Trash2 } from "lucide-react";
import {
  createContext, type ReactNode, startTransition, useActionState, useContext, useEffect, useId, useRef, useState,
} from "react";
import {
  AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter,
  AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger,
} from "@/components/ui/dialog";
import { INITIAL_ACTION, type ActionResult } from "@/lib/actions/result";
import { cn } from "@/lib/utils";

type FormAction = (prev: ActionResult, formData: FormData) => Promise<ActionResult>;

const FieldErrors = createContext<Record<string, string> | undefined>(undefined);

/** Inline result message for a form. */
export function FormMessage({ state }: { state: ActionResult }) {
  if (!state.message) return null;
  return (
    <p
      role={state.ok ? "status" : "alert"}
      className={cn(
        "flex items-start gap-2 rounded-lg px-3 py-2 text-[13px]",
        state.ok ? "bg-success-soft text-success" : "bg-danger-soft text-danger",
      )}
    >
      {state.ok ? <CheckCircle2 className="mt-0.5 size-4 shrink-0" aria-hidden /> : <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />}
      {state.message}
    </p>
  );
}

/**
 * Dialog containing a form bound to a server action. Validation errors show
 * beside fields; on success the dialog closes and the page data refreshes
 * (the action revalidates the route).
 */
export function FormDialog({
  trigger, title, description, action, submitLabel = "Save", children, wide = false, onSuccess,
}: {
  trigger: ReactNode;
  title: string;
  description?: string;
  action: FormAction;
  submitLabel?: string;
  children: ReactNode;
  wide?: boolean;
  onSuccess?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [formKey, setFormKey] = useState(0);
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) setFormKey((k) => k + 1); // fresh form state each time it opens
      }}
    >
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className={cn("max-h-[90dvh] overflow-y-auto", wide ? "sm:max-w-2xl" : "sm:max-w-lg")}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          {description ? <DialogDescription>{description}</DialogDescription> : null}
        </DialogHeader>
        <ActionForm
          key={formKey}
          action={action}
          submitLabel={submitLabel}
          onSuccess={() => {
            setOpen(false);
            onSuccess?.();
          }}
          onCancel={() => setOpen(false)}
        >
          {children}
        </ActionForm>
      </DialogContent>
    </Dialog>
  );
}

/** A form bound to a server action, usable inline or inside FormDialog. */
export function ActionForm({
  action, children, submitLabel = "Save", pendingLabel = "Saving…", submitVariant = "default", onSuccess, onCancel, className, resetOnSuccess = false, inlineSuccess = false,
}: {
  action: FormAction;
  children: ReactNode;
  submitLabel?: string;
  pendingLabel?: string;
  submitVariant?: "default" | "outline" | "secondary";
  onSuccess?: () => void;
  onCancel?: () => void;
  className?: string;
  resetOnSuccess?: boolean;
  inlineSuccess?: boolean;
}) {
  const [state, formAction, pending] = useActionState(action, INITIAL_ACTION);
  const formRef = useRef<HTMLFormElement>(null);
  const handled = useRef<number | undefined>(undefined);
  useEffect(() => {
    if (state.ok && state.nonce !== handled.current) {
      handled.current = state.nonce;
      if (resetOnSuccess) formRef.current?.reset();
      onSuccess?.();
    }
  }, [state, onSuccess, resetOnSuccess]);
  return (
    <form
      ref={formRef}
      // Submitting through onSubmit (not the action prop) keeps what the user
      // typed when validation fails: React resets action-bound forms after
      // every submission, which would wipe the fields the errors refer to.
      onSubmit={(event) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        startTransition(() => formAction(data));
      }}
      className={cn("space-y-4", className)}
      noValidate
    >
      <FieldErrors value={state.fieldErrors}>{children}</FieldErrors>
      {!state.ok || inlineSuccess ? <FormMessage state={state} /> : null}
      <DialogFooterOrRow>
        {onCancel ? (
          <Button type="button" variant="ghost" onClick={onCancel} disabled={pending}>
            Cancel
          </Button>
        ) : null}
        <Button type="submit" disabled={pending} variant={submitVariant}>
          {pending ? <Loader2 className="animate-spin" aria-hidden /> : null}
          {pending ? pendingLabel : submitLabel}
        </Button>
      </DialogFooterOrRow>
    </form>
  );
}

function DialogFooterOrRow({ children }: { children: ReactNode }) {
  return <DialogFooter className="gap-2 pt-1">{children}</DialogFooter>;
}

// ---------------------------------------------------------------------------
// Fields. Native inputs so values post with the form and work without JS.
// ---------------------------------------------------------------------------

const inputClass =
  "h-9 w-full rounded-lg border border-input bg-white px-3 text-[13.5px] text-navy-900 shadow-xs transition-colors placeholder:text-navy-500/60 focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30 focus-visible:outline-none disabled:opacity-60 aria-invalid:border-danger aria-invalid:ring-danger/20";

interface FieldProps {
  name: string;
  label: string;
  hint?: string;
  required?: boolean;
  className?: string;
}

function FieldShell({ name, label, hint, required, className, children }: FieldProps & { children: (id: string, describedBy: string | undefined, invalid: boolean) => ReactNode }) {
  const errors = useContext(FieldErrors);
  const error = errors?.[name];
  const id = useId();
  const describedBy = [error ? `${id}-error` : null, hint ? `${id}-hint` : null].filter(Boolean).join(" ") || undefined;
  return (
    <div className={cn("space-y-1.5", className)}>
      <label htmlFor={id} className="text-[12.5px] font-medium text-navy-800">
        {label}
        {required ? <span className="text-danger" aria-hidden> *</span> : null}
      </label>
      {children(id, describedBy, Boolean(error))}
      {hint && !error ? <p id={`${id}-hint`} className="text-[11.5px] text-muted-foreground">{hint}</p> : null}
      {error ? <p id={`${id}-error`} className="text-[12px] text-danger">{error}</p> : null}
    </div>
  );
}

export function TextField({
  type = "text", defaultValue, placeholder, inputMode, maxLength, step, min, max, ...props
}: FieldProps & {
  type?: "text" | "email" | "tel" | "date" | "month" | "number" | "url";
  defaultValue?: string | number | null;
  placeholder?: string;
  inputMode?: "decimal" | "numeric" | "text";
  maxLength?: number;
  step?: string;
  min?: string;
  max?: string;
}) {
  return (
    <FieldShell {...props}>
      {(id, describedBy, invalid) => (
        <input
          id={id} name={props.name} type={type} defaultValue={defaultValue ?? undefined} placeholder={placeholder}
          inputMode={inputMode} maxLength={maxLength} step={step} min={min} max={max} required={props.required}
          aria-invalid={invalid || undefined} aria-describedby={describedBy} className={inputClass}
        />
      )}
    </FieldShell>
  );
}

/** Money input: decimal keyboard, accepts commas, validated on the server to 2 decimals. */
export function MoneyField(props: FieldProps & { defaultValue?: number | null; placeholder?: string }) {
  return (
    <TextField
      {...props}
      inputMode="decimal"
      defaultValue={props.defaultValue === null || props.defaultValue === undefined ? undefined : props.defaultValue.toFixed(2)}
      placeholder={props.placeholder ?? "0.00"}
    />
  );
}

export function TextareaField({ defaultValue, rows = 3, maxLength, ...props }: FieldProps & { defaultValue?: string | null; rows?: number; maxLength?: number }) {
  return (
    <FieldShell {...props}>
      {(id, describedBy, invalid) => (
        <textarea
          id={id} name={props.name} rows={rows} defaultValue={defaultValue ?? undefined} maxLength={maxLength}
          aria-invalid={invalid || undefined} aria-describedby={describedBy}
          className={cn(inputClass, "h-auto py-2")}
        />
      )}
    </FieldShell>
  );
}

export interface SelectOption {
  value: string;
  label: string;
}

export function SelectField({
  options, defaultValue, placeholder, ...props
}: FieldProps & { options: SelectOption[]; defaultValue?: string | null; placeholder?: string }) {
  return (
    <FieldShell {...props}>
      {(id, describedBy, invalid) => (
        <select
          id={id} name={props.name} defaultValue={defaultValue ?? ""} required={props.required}
          aria-invalid={invalid || undefined} aria-describedby={describedBy} className={cn(inputClass, "pr-8")}
        >
          {placeholder !== undefined ? <option value="">{placeholder}</option> : null}
          {options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      )}
    </FieldShell>
  );
}

export function CheckboxField({ name, label, defaultChecked, hint }: { name: string; label: string; defaultChecked?: boolean; hint?: string }) {
  const id = useId();
  return (
    <div className="flex items-start gap-2">
      <input id={id} name={name} type="checkbox" defaultChecked={defaultChecked} className="mt-0.5 size-4 rounded border-input accent-navy-900" />
      <label htmlFor={id} className="text-[13px] text-navy-800">
        {label}
        {hint ? <span className="block text-[11.5px] text-muted-foreground">{hint}</span> : null}
      </label>
    </div>
  );
}

export function FieldGrid({ children, cols = 2 }: { children: ReactNode; cols?: 2 | 3 }) {
  return <div className={cn("grid grid-cols-1 gap-3", cols === 2 ? "sm:grid-cols-2" : "sm:grid-cols-3")}>{children}</div>;
}

/** Hidden input helper. */
export function Hidden({ name, value }: { name: string; value: string | number | null | undefined }) {
  return <input type="hidden" name={name} value={value ?? ""} />;
}

/**
 * Destructive action behind a confirmation dialog. The action receives the
 * hidden fields; failures are shown inside the dialog.
 */
export function ConfirmAction({
  trigger, title, description, confirmLabel = "Delete", action, fields, destructive = true,
}: {
  trigger?: ReactNode;
  title: string;
  description: ReactNode;
  confirmLabel?: string;
  action: FormAction;
  fields: Record<string, string>;
  destructive?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState(action, INITIAL_ACTION);
  const handled = useRef<number | undefined>(undefined);
  useEffect(() => {
    if (state.ok && state.nonce !== handled.current) {
      handled.current = state.nonce;
      setOpen(false);
    }
  }, [state]);
  return (
    <AlertDialog open={open} onOpenChange={setOpen}>
      <AlertDialogTrigger asChild>
        {trigger ?? (
          <Button variant="ghost" size="icon-sm" aria-label={title}>
            <Trash2 aria-hidden />
          </Button>
        )}
      </AlertDialogTrigger>
      <AlertDialogContent>
        <form action={formAction} className="space-y-4">
          {Object.entries(fields).map(([k, v]) => (
            <input key={k} type="hidden" name={k} value={v} />
          ))}
          <AlertDialogHeader>
            <AlertDialogTitle>{title}</AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-2 text-[13px] text-muted-foreground">{description}</div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          {!state.ok ? <FormMessage state={state} /> : null}
          <AlertDialogFooter>
            <AlertDialogCancel type="button" disabled={pending}>Cancel</AlertDialogCancel>
            {/* A plain submit button: AlertDialogAction would close the dialog before the action finishes. */}
            <Button type="submit" disabled={pending} variant={destructive ? "destructive" : "default"}>
              {pending ? <Loader2 className="animate-spin" aria-hidden /> : null}
              {confirmLabel}
            </Button>
          </AlertDialogFooter>
        </form>
      </AlertDialogContent>
    </AlertDialog>
  );
}
