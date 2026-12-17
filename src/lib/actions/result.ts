/**
 * Shared shape returned by every server action, plus helpers that turn
 * validation and database errors into messages a user can act on.
 * Safe to import from client components (no server-only code).
 */

export interface ActionResult {
  ok: boolean;
  message: string | null;
  fieldErrors?: Record<string, string>;
  /** Increments on every submission so forms can react to repeated results. */
  nonce?: number;
}

export const INITIAL_ACTION: ActionResult = { ok: false, message: null };

interface PgError {
  code?: string;
  message: string;
  details?: string | null;
  hint?: string | null;
}

/** Maps PostgreSQL / PostgREST error codes to plain-language messages. */
export function describeDbError(error: PgError, subject = "record"): string {
  switch (error.code) {
    case "23505":
      return `A ${subject} with the same identifier already exists. ${uniqueHint(error)}`.trim();
    case "23P01":
      return error.message.includes("overlapping lease")
        ? "That space already has an active or pending lease for those dates. Adjust the dates or end the other lease first."
        : "The dates overlap with an existing record.";
    case "23503":
      // Delete guards explain themselves ("... cannot be deleted. Set ... instead.").
      if (/cannot be deleted/.test(error.message)) return error.message;
      return `This ${subject} is referenced by other records, or refers to a record that no longer exists.`;
    case "23514":
      return `The ${subject} failed a validation rule: ${error.message}`;
    case "42501":
    case "PGRST301":
      return "Your role does not allow this change.";
    case "P0002":
    case "PGRST116":
      return `The ${subject} was not found, or you do not have access to it.`;
    default:
      return `The ${subject} could not be saved: ${error.message}`;
  }
}

function uniqueHint(error: PgError): string {
  const m = /Key \(([^)]+)\)/.exec(error.details ?? "");
  return m ? `(${m[1]!.replace(/organization_id, ?/, "")} must be unique.)` : "";
}

export function ok(message: string): ActionResult {
  return { ok: true, message, nonce: Date.now() };
}

export function fail(message: string, fieldErrors?: Record<string, string>): ActionResult {
  return { ok: false, message, fieldErrors, nonce: Date.now() };
}

/**
 * An update or delete that matched no row. Row Level Security hides rows a
 * role cannot change instead of raising an error, so a write that affected
 * nothing must not be reported as saved.
 */
export function notChanged(subject: string): ActionResult {
  return fail(`The ${subject} was not found, or your role cannot change it.`);
}
