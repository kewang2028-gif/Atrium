import "server-only";
import Anthropic, { CredentialsError } from "@anthropic-ai/sdk";

/**
 * Claude API access for the statement workflow. Server only: the client and
 * its credentials never reach the browser.
 *
 * Credentials are resolved by the SDK, in order: ANTHROPIC_API_KEY,
 * ANTHROPIC_AUTH_TOKEN, then a sign-in profile created with `ant auth login`.
 * Nothing here reads, logs or stores a credential.
 *
 * Model and features were checked against the current Claude API reference
 * (Claude Opus 5.5; structured outputs; PDF document input; server-side
 * refusal fallback beta). Thinking is always on for this model and is not
 * configured; depth is set with `effort`.
 */
export const CLAUDE_MODEL = "claude-opus-5-5";

/**
 * Server-side refusal fallback: if the model declines a request for policy
 * reasons, the API re-runs it on a fallback model chosen by the API inside
 * the same call. Opt-in, per the API documentation.
 */
export const FALLBACK_BETA = "server-side-fallback-2026-07-01";

let client: Anthropic | null = null;

export function getClaude(): Anthropic {
  // The SDK retries connection errors, 408/409/429 and 5xx with backoff.
  client ??= new Anthropic({ maxRetries: 2, timeout: 15 * 60 * 1000 });
  return client;
}

export type AiState = "configured" | "not_configured" | "unavailable";

export interface AiStatus {
  state: AiState;
  message: string;
  checkedAt: string;
}

let cached: { status: AiStatus; at: number } | null = null;
const STATUS_TTL_MS = 5 * 60 * 1000;

/**
 * Whether the server can reach the Claude API with the configured
 * credentials. Uses the Models API (no tokens are billed) and caches the
 * answer for five minutes.
 */
export async function getAiStatus(force = false): Promise<AiStatus> {
  if (!force && cached && Date.now() - cached.at < STATUS_TTL_MS) return cached.status;
  let status: AiStatus;
  try {
    await getClaude().models.retrieve(CLAUDE_MODEL, {}, { maxRetries: 0, timeout: 15_000 });
    status = { state: "configured", message: `Connected. Model: ${CLAUDE_MODEL}.`, checkedAt: new Date().toISOString() };
  } catch (error) {
    const { message, notConfigured } = describeAiError(error);
    status = { state: notConfigured ? "not_configured" : "unavailable", message, checkedAt: new Date().toISOString() };
  }
  cached = { status, at: Date.now() };
  return status;
}

/** Turns SDK errors into messages a user can act on. Never includes credentials. */
export function describeAiError(error: unknown): { message: string; notConfigured: boolean; retryable: boolean } {
  if (error instanceof CredentialsError) {
    return {
      message: "The Claude API is not configured on the server. An administrator needs to sign in with `ant auth login` or set ANTHROPIC_API_KEY, then restart the app.",
      notConfigured: true, retryable: false,
    };
  }
  if (error instanceof Anthropic.AuthenticationError) {
    return { message: "The Claude API rejected the server's credentials. The sign-in may have expired: sign in again or replace the API key.", notConfigured: true, retryable: false };
  }
  if (error instanceof Anthropic.PermissionDeniedError) {
    return { message: `The configured Claude account does not have access to ${CLAUDE_MODEL}.`, notConfigured: false, retryable: false };
  }
  if (error instanceof Anthropic.NotFoundError) {
    return { message: `The model ${CLAUDE_MODEL} was not found for this account.`, notConfigured: false, retryable: false };
  }
  if (error instanceof Anthropic.RateLimitError) {
    return { message: "The Claude API rate limit was reached. Wait a minute and try again.", notConfigured: false, retryable: true };
  }
  if (error instanceof Anthropic.BadRequestError) {
    const detail = error.message.toLowerCase();
    if (detail.includes("credit balance")) {
      return { message: "The Claude account has no credits left. Add credits in the Claude Console billing settings.", notConfigured: false, retryable: false };
    }
    if (detail.includes("too long") || detail.includes("too large") || detail.includes("pages")) {
      return { message: "The document is too large for one request (limit: 32 MB and 600 pages). Upload a shorter statement.", notConfigured: false, retryable: false };
    }
    return { message: `The Claude API could not process the request: ${error.message.slice(0, 300)}`, notConfigured: false, retryable: false };
  }
  if (error instanceof Anthropic.APIConnectionTimeoutError) {
    return { message: "The Claude API took too long to respond. Try again.", notConfigured: false, retryable: true };
  }
  if (error instanceof Anthropic.APIConnectionError) {
    return { message: "The server could not reach the Claude API. Check the network connection and try again.", notConfigured: false, retryable: true };
  }
  if (error instanceof Anthropic.InternalServerError) {
    return { message: "The Claude API is temporarily unavailable or overloaded. Try again shortly.", notConfigured: false, retryable: true };
  }
  if (error instanceof Anthropic.APIError) {
    return { message: `The Claude API returned an error (${error.status ?? "no status"}).`, notConfigured: false, retryable: false };
  }
  return { message: error instanceof Error ? error.message : "Unexpected error calling the Claude API.", notConfigured: false, retryable: false };
}

/** Thrown when a reply cannot be used (refusal, truncation, schema failure). */
export class AiOutputError extends Error {}

interface ReplyLike {
  stop_reason: string | null;
  stop_details?: { category?: string | null; explanation?: string | null } | null;
  content: Array<{ type: string; text?: string }>;
}

/**
 * Checks why generation stopped before any content is used. A refusal or a
 * reply cut off at max_tokens is never treated as a usable answer.
 */
export function assertCompleteReply(reply: ReplyLike, what: string): void {
  if (reply.stop_reason === "refusal") {
    throw new AiOutputError(`The model declined to produce the ${what}${reply.stop_details?.category ? ` (category: ${reply.stop_details.category})` : ""}. Nothing was saved.`);
  }
  if (reply.stop_reason === "max_tokens") {
    throw new AiOutputError(`The ${what} was too long and the reply was cut off, so it was not used. Try a shorter document.`);
  }
  if (reply.stop_reason !== "end_turn" && reply.stop_reason !== "stop_sequence") {
    throw new AiOutputError(`The ${what} ended unexpectedly (${reply.stop_reason ?? "no stop reason"}). Nothing was saved.`);
  }
}

export function replyText(reply: ReplyLike): string {
  return reply.content.filter((b) => b.type === "text").map((b) => b.text ?? "").join("");
}
