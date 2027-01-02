import { existsSync, readFileSync } from "node:fs";

import pg from "pg";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

async function readCalls() {
  if (process.env.DATABASE_URL) {
    const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
    await client.connect();
    const { rows } = await client.query(
      `SELECT at, task, model, ok, input_tokens AS "inputTokens", output_tokens AS "outputTokens", cost::float8 AS cost
       FROM llm_calls ORDER BY at`,
    );
    await client.end();
    return rows.map((row) => ({ ...row, at: row.at.toISOString() }));
  }
  const file = process.env.CALL_LOG || ".data/llm-calls.jsonl";
  if (!existsSync(file)) return [];
  return readFileSync(file, "utf8").trim().split("\n").map((line) => JSON.parse(line));
}

const groups = new Map();
for (const call of await readCalls()) {
  const day = call.at.slice(0, 10);
  const key = [day, call.task, call.model].join(" ");
  const group = groups.get(key) ?? { day, task: call.task, model: call.model, calls: 0, failed: 0, input: 0, output: 0, dollars: null };
  group.calls++;
  if (!call.ok) group.failed++;
  group.input += call.inputTokens ?? 0;
  group.output += call.outputTokens ?? 0;
  if (call.cost !== null) group.dollars = (group.dollars ?? 0) + call.cost;
  groups.set(key, group);
}

if (groups.size === 0) {
  console.log("No AI calls yet. Run a flow first.");
} else {
  console.table([...groups.values()].map((group) => ({ ...group, dollars: group.dollars?.toFixed(6) ?? "no price set" })));
}
