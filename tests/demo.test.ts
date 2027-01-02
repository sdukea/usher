import { expect, test } from "vitest";

import type { Answer } from "@/lib/graph";
import { parseDrawing } from "@/lib/draw-flow";
import { sortInbox } from "@/lib/sort-inbox";

import demo from "../scripts/demo-flow.json";

test("the demo has every answer for its bakery flow", async () => {
  const { graph, messages } = parseDrawing(JSON.stringify(demo.reply), demo.description)!;
  const answers: Record<string, Record<string, string>> = demo.answers;
  const sorted = await sortInbox(graph, messages, async (question, waiting) =>
    waiting.map((message) => answers[question][message] as Answer),
  );
  expect(sorted.map((item) => item.outcome)).toEqual(["Maria", "Me", "Tom", "Tom", "Me", "Tom"]);
});
