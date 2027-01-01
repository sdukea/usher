import { randomUUID } from "node:crypto";
import { readdir, rm } from "node:fs/promises";
import path from "node:path";

import { hasDatabase, query } from "@/lib/db";
import { readJson, UUID, writeJson } from "@/lib/files";
import type { Graph } from "@/lib/graph";

export type Connection = { id: string; owner: string; graph: Graph; slackUrl: string; createdAt: string };
export type PublicConnection = Pick<Connection, "id" | "graph">;

type Store = {
  save(connection: Connection): Promise<void>;
  load(id: string): Promise<Connection | null>;
  find(owner: string): Promise<Connection | null>;
  remove(owner: string): Promise<void>;
};

function folder() {
  return process.env.CONNECTIONS_DIR || path.join(process.cwd(), ".data", "connections");
}

const fileStore: Store = {
  save: (connection) => writeJson(path.join(folder(), `${connection.id}.json`), connection),
  load: (id) => readJson<Connection>(path.join(folder(), `${id}.json`)),
  async find(owner) {
    const names = await readdir(/* turbopackIgnore: true */ folder()).catch(() => []);
    const ids = names.filter((name) => name.endsWith(".json")).map((name) => name.slice(0, -".json".length));
    const all = await Promise.all(ids.map((id) => fileStore.load(id)));
    return all.find((connection) => connection?.owner === owner) ?? null;
  },
  async remove(owner) {
    const connection = await fileStore.find(owner);
    if (connection) await rm(path.join(folder(), `${connection.id}.json`), { force: true });
  },
};

const databaseStore: Store = {
  async save(connection) {
    await query(
      `INSERT INTO connections (id, owner, data) VALUES ($1, $2, $3)
       ON CONFLICT (owner) DO UPDATE SET id = EXCLUDED.id, data = EXCLUDED.data`,
      [connection.id, connection.owner, JSON.stringify(connection)],
    );
  },
  async load(id) {
    const rows = await query<{ data: Connection }>("SELECT data FROM connections WHERE id = $1", [id]);
    return rows[0]?.data ?? null;
  },
  async find(owner) {
    const rows = await query<{ data: Connection }>("SELECT data FROM connections WHERE owner = $1", [owner]);
    return rows[0]?.data ?? null;
  },
  async remove(owner) {
    await query("DELETE FROM connections WHERE owner = $1", [owner]);
  },
};

function store() {
  return hasDatabase() ? databaseStore : fileStore;
}

export async function loadConnection(id: string): Promise<Connection | null> {
  return UUID.test(id) ? store().load(id) : null;
}

export function findConnection(owner: string): Promise<Connection | null> {
  return store().find(owner);
}

export function removeConnection(owner: string): Promise<void> {
  return store().remove(owner);
}

export async function saveConnection(owner: string, graph: Graph, slackUrl: string): Promise<Connection> {
  const current = await store().find(owner);
  const connection = {
    id: current?.id ?? randomUUID(),
    owner,
    graph,
    slackUrl,
    createdAt: current?.createdAt ?? new Date().toISOString(),
  };
  await store().save(connection);
  return connection;
}

export function toPublicConnection({ id, graph }: Connection): PublicConnection {
  return { id, graph };
}
