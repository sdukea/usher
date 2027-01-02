import { Pool } from "pg";

const SCHEMA = `
  SELECT pg_advisory_xact_lock(7201);
  CREATE TABLE IF NOT EXISTS runs (
    id uuid PRIMARY KEY,
    owner text NOT NULL,
    data jsonb NOT NULL,
    created_at timestamptz NOT NULL
  );
  CREATE INDEX IF NOT EXISTS runs_owner ON runs (owner, created_at DESC);
  CREATE INDEX IF NOT EXISTS runs_created_at ON runs (created_at);
  CREATE TABLE IF NOT EXISTS usage (
    day date NOT NULL,
    who text NOT NULL,
    questions integer NOT NULL,
    PRIMARY KEY (day, who)
  );
  CREATE TABLE IF NOT EXISTS connections (
    id uuid PRIMARY KEY,
    owner text NOT NULL UNIQUE,
    data jsonb NOT NULL
  );
  CREATE TABLE IF NOT EXISTS llm_calls (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    at timestamptz NOT NULL DEFAULT now(),
    task text NOT NULL,
    model text NOT NULL,
    ok boolean NOT NULL,
    input_tokens integer,
    output_tokens integer,
    cost numeric,
    ms integer NOT NULL
  );
`;

let pool: Pool | undefined;
let ready: Promise<unknown> | undefined;

export function hasDatabase() {
  return Boolean(process.env.DATABASE_URL);
}

export async function query<Row extends object>(text: string, values: unknown[] = []): Promise<Row[]> {
  pool ??= new Pool({ connectionString: process.env.DATABASE_URL, max: 5 });
  ready ??= pool.query(SCHEMA).catch((error) => {
    ready = undefined;
    throw error;
  });
  await ready;
  return (await pool.query<Row>(text, values)).rows;
}
