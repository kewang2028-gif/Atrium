import "server-only";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { AiOutputError, assertCompleteReply, CLAUDE_MODEL, FALLBACK_BETA, getClaude, replyText } from "@/lib/ai/claude";
import { verifyCommentary, type CommentaryFacts, type CommentaryVerification } from "./commentary-facts";
import { CommentarySchema, type Commentary } from "./schema";

const SYSTEM = `You write variance commentary on a commercial real estate operating statement for asset managers. You are given computed facts only. Your output is reviewed by a person before anyone relies on it.

Rules
- Use only the figures in the facts. Quote amounts exactly as given (you may round to whole dollars) and percentages to one decimal place. Do not add, average or derive new figures.
- Every observation must cite the fact ids it relies on in "references", with the period of each cited figure.
- Keep facts and explanations apart. "fact" states what the figures show. "possible_explanations" lists plausible reasons to investigate, phrased as possibilities ("could reflect", "may be worth checking whether"), never as established causes. If nothing reasonable can be suggested, leave it empty. Never invent events, tenants, contracts or dates.
- Variance = current minus comparison. "favourable" is already computed: revenue and NOI above the comparison, or expenses below it, are favourable. Contra revenue (vacancy, concessions, bad debt, loss to lease) is negative, so a more negative value is unfavourable.
- Cover, where the facts support it: NOI performance, revenue reductions, expense increases, margin change, budget differences (only when the comparison is the approved budget), unusual movements, expense control opportunities, and items that need attention. Prefer significant movements (marked "significant"). Do not pad: omit a topic the facts do not support.
- If there is no comparison, describe the composition of revenue, expenses and NOI and say that variances cannot be assessed.
- Put anything the data cannot show (missing comparison, unmapped lines, validation notes) in data_limitations.
- The executive summary is 3 to 5 sentences of observed facts, no speculation.`;

export interface CommentaryResult {
  commentary: Commentary;
  verification: CommentaryVerification;
  model: string;
  usage: { input_tokens: number; output_tokens: number };
}

export async function generateCommentary(facts: CommentaryFacts): Promise<CommentaryResult> {
  const stream = getClaude().beta.messages.stream({
    model: CLAUDE_MODEL,
    max_tokens: 32000,
    betas: [FALLBACK_BETA],
    fallbacks: "default",
    system: SYSTEM,
    output_config: { effort: "high", format: betaZodOutputFormat(CommentarySchema) },
    messages: [{
      role: "user",
      content: `Facts for the commentary (JSON):\n${JSON.stringify(facts)}\n\nWrite the commentary now.`,
    }],
  });
  const reply = await stream.finalMessage();
  assertCompleteReply(reply, "commentary");

  let commentary = reply.parsed_output as Commentary | null | undefined;
  if (!commentary) {
    let json: unknown;
    try {
      json = JSON.parse(replyText(reply));
    } catch {
      throw new AiOutputError("The commentary reply was not valid JSON. Nothing was saved; try again.");
    }
    const check = CommentarySchema.safeParse(json);
    if (!check.success) throw new AiOutputError("The commentary reply did not match the expected structure. Nothing was saved; try again.");
    commentary = check.data;
  }
  if (!commentary.executive_summary.trim()) throw new AiOutputError("The commentary came back empty. Nothing was saved; try again.");

  return {
    commentary,
    verification: verifyCommentary(commentary, facts),
    model: reply.model,
    usage: { input_tokens: reply.usage.input_tokens, output_tokens: reply.usage.output_tokens },
  };
}
