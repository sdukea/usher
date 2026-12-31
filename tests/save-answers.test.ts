import { writeFile } from "node:fs/promises";

import { expect, test } from "vitest";

import { askAboutAll, parseAnswers } from "@/lib/ask-model";
import type { Answer } from "@/lib/graph";
import { findSaved, sortInbox } from "@/lib/sort-inbox";
import { templates } from "@/lib/templates";

test.runIf(process.env.SAVE_ANSWERS)(
  "asks the model about the sample inboxes and saves the answers",
  async () => {
    process.loadEnvFile(".env.local");
    const saved: Record<string, Record<string, Answer>> = {};
    for (const { graph, messages } of templates) {
      const ask = async (question: string, waiting: string[]) => {
        const answers = parseAnswers(await askAboutAll(question, waiting), waiting.length);
        if (!answers) throw new Error(`No clear answers to "${question}"`);
        saved[question] = Object.fromEntries(waiting.map((message, index) => [message, answers[index]]));
        return answers;
      };
      const sorted = await sortInbox(graph, messages, ask, () => null);
      console.table(sorted.map(({ message, outcome }) => ({ message, outcome })));
    }
    await writeFile("src/lib/saved-answers.json", `${JSON.stringify(saved, null, 2)}\n`);
  },
  180_000,
);

test.skipIf(process.env.SAVE_ANSWERS).each(templates)("$name can be sorted without the model", async ({ graph, messages }) => {
  const sorted = await sortInbox(graph, messages, () => {
    throw new Error("A saved answer is missing. Run: SAVE_ANSWERS=1 npm test -- save-answers");
  });
  expect(new Set(sorted.map((item) => item.outcome)).size).toBe(4);
  expect(findSaved(graph.nodes[0].text, messages[0])).not.toBeNull();
});
