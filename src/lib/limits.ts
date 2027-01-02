import { hasDatabase, query } from "@/lib/db";

const EVERYONE = "everyone";
const KEEP_DAYS = 7;
const TODAY = "(now() AT TIME ZONE 'utc')::date";

function limit(name: string, fallback: number) {
  const value = Number(process.env[name]);
  return Number.isInteger(value) && value > 0 ? value : fallback;
}

export function limits() {
  return {
    visitor: limit("VISITOR_DAILY_QUESTIONS", 20),
    everyone: limit("TOTAL_DAILY_QUESTIONS", 90),
    messages: limit("FORM_DAILY_MESSAGES", 50),
  };
}

function describe(who: "visitor" | "everyone") {
  return who === "visitor"
    ? "You have used all your questions for today. Come back tomorrow, or run Usher on your own computer."
    : "This demo has used all its free questions for today. Come back tomorrow, or run Usher on your own computer.";
}

export async function findLimit(client: string): Promise<string | null> {
  if (!hasDatabase()) return null;
  const rows = await query<{ who: string; questions: number }>(
    `SELECT who, questions FROM usage WHERE day = ${TODAY} AND who IN ($1, $2)`,
    [client, EVERYONE],
  );
  const used = new Map(rows.map((row) => [row.who, row.questions]));
  if ((used.get(client) ?? 0) >= limits().visitor) return describe("visitor");
  if ((used.get(EVERYONE) ?? 0) >= limits().everyone) return describe("everyone");
  return null;
}

async function count(who: string, max: number) {
  const rows = await query(
    `INSERT INTO usage (day, who, questions) VALUES (${TODAY}, $1, 1)
     ON CONFLICT (day, who) DO UPDATE SET questions = usage.questions + 1
     WHERE usage.questions < $2
     RETURNING questions`,
    [who, max],
  );
  return rows.length === 1;
}

export async function takeQuestion(client: string): Promise<string | null> {
  if (!hasDatabase()) return null;
  if (!(await count(client, limits().visitor))) return describe("visitor");
  if (!(await count(EVERYONE, limits().everyone))) return describe("everyone");
  return null;
}

export async function takeMessage(connectionId: string): Promise<boolean> {
  return !hasDatabase() || count(`messages:${connectionId}`, limits().messages);
}

export async function deleteOldData() {
  if (!hasDatabase()) return;
  await query("DELETE FROM runs WHERE created_at < now() - make_interval(days => $1)", [KEEP_DAYS]);
  await query(`DELETE FROM usage WHERE day < ${TODAY} - $1::int`, [KEEP_DAYS]);
}
