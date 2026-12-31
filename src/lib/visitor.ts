import { createHash, randomUUID } from "node:crypto";

import { cookies, headers } from "next/headers";

import type { Visitor } from "@/lib/run-types";

const COOKIE = "usher_visitor";
const YEAR = 60 * 60 * 24 * 365;

function hashAddress(address: string) {
  const day = new Date().toISOString().slice(0, 10);
  return createHash("sha256").update(`${day}:${address}:${process.env.DATABASE_URL}`).digest("hex");
}

export async function getVisitor(): Promise<Visitor> {
  const jar = await cookies();
  let owner = jar.get(COOKIE)?.value;
  if (!owner) {
    owner = randomUUID();
    jar.set(COOKIE, owner, {
      httpOnly: true,
      sameSite: "lax",
      secure: Boolean(process.env.VERCEL),
      maxAge: YEAR,
      path: "/",
    });
  }
  const address = (await headers()).get("x-forwarded-for")?.split(",")[0].trim() || "local";
  return { owner, client: hashAddress(address) };
}
