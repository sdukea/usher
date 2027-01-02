import { appendFile, mkdir } from "node:fs/promises";
import path from "node:path";

import { hasDatabase, query } from "@/lib/db";

export type Task = "answer" | "inbox" | "flow";

type Call = {
  task: Task;
  model: string;
  ok: boolean;
  inputTokens: number | null;
  outputTokens: number | null;
  ms: number;
};

function findCost({ inputTokens, outputTokens }: Call): number | null {
  const { LLM_INPUT_PRICE, LLM_OUTPUT_PRICE } = process.env;
  if (!LLM_INPUT_PRICE || !LLM_OUTPUT_PRICE || inputTokens === null || outputTokens === null) return null;
  const cost = (inputTokens * Number(LLM_INPUT_PRICE) + outputTokens * Number(LLM_OUTPUT_PRICE)) / 1_000_000;
  return Number.isFinite(cost) ? cost : null;
}

export async function logCall(call: Call) {
  const cost = findCost(call);
  try {
    if (hasDatabase()) {
      await query(
        `INSERT INTO llm_calls (task, model, ok, input_tokens, output_tokens, cost, ms)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [call.task, call.model, call.ok, call.inputTokens, call.outputTokens, cost, call.ms],
      );
      return;
    }
    const file = process.env.CALL_LOG || path.join(process.cwd(), ".data", "llm-calls.jsonl");
    await mkdir(path.dirname(file), { recursive: true });
    await appendFile(file, `${JSON.stringify({ at: new Date().toISOString(), ...call, cost })}\n`);
  } catch (error) {
    console.error("Could not log an AI call:", error instanceof Error ? error.message : error);
  }
}
