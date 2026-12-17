import "server-only";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { sanitizeExtraction } from "./normalize";
import { ExtractionSchema } from "./schema";
import type { ExtractionResult } from "./extract";

/**
 * TEST-ONLY fixture replay. When STATEMENT_FIXTURE_REPLAY=1 in a non-production
 * build, an upload whose bytes match one of the fictional test files in
 * tests/fixtures/statements is "extracted" from that file's recorded ground
 * truth instead of calling the Claude API. This lets the mapping, validation,
 * comparison and approval steps be tested without API credentials.
 *
 * The result is labelled everywhere it appears (model name and a warning), so
 * it can never be mistaken for AI output. Any other file is extracted normally.
 */
export const FIXTURE_MODEL = "fixture-replay (test data, not AI)";

export function fixtureReplayEnabled(): boolean {
  return process.env.STATEMENT_FIXTURE_REPLAY === "1" && process.env.NODE_ENV !== "production";
}

export async function replayFixture(bytes: Uint8Array, kind: "pdf" | "spreadsheet" | "csv"): Promise<ExtractionResult | null> {
  if (!fixtureReplayEnabled()) return null;
  const sha = createHash("sha256").update(bytes).digest("hex");
  let manifest: { fixtures: Array<{ key: string; sha256: string; simulatedExtraction: unknown }> };
  try {
    manifest = JSON.parse(await readFile(join(process.cwd(), "tests", "fixtures", "statements", "manifest.json"), "utf8"));
  } catch {
    return null;
  }
  const hit = manifest.fixtures.find((f) => f.sha256 === sha);
  if (!hit) return null;
  const parsed = ExtractionSchema.parse(hit.simulatedExtraction);
  const { extraction, warnings } = sanitizeExtraction(parsed);
  return {
    extraction,
    model: FIXTURE_MODEL,
    meta: {
      document: extraction.document,
      reported_totals: extraction.reported_totals,
      warnings: [
        `Fixture replay: rows come from the recorded ground truth of test file "${hit.key}", not from the Claude API.`,
        ...warnings,
      ],
      input: { kind, characters: null, redactions: 0, truncated: false },
      usage: null,
    },
  };
}
