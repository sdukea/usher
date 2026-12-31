import { type Answer, findStarts, type Graph, nextNodeId } from "@/lib/graph";
import savedAnswers from "@/lib/saved-answers.json";

export type SortedMessage = {
  message: string;
  path: { nodeId: string; answer: Answer | null }[];
  outcome: string | null;
};
export type SortedInbox = { messages: SortedMessage[]; questionsUsed: number };
export type AskAll = (question: string, messages: string[]) => Promise<Answer[]>;

const saved: Record<string, Record<string, string>> = savedAnswers;

export function findSaved(question: string, message: string): Answer | null {
  const answer = saved[question]?.[message];
  return answer === "YES" || answer === "NO" ? answer : null;
}

export async function sortInbox(
  graph: Graph,
  messages: string[],
  askAll: AskAll,
  lookUp = findSaved,
): Promise<SortedMessage[]> {
  const nodes = new Map(graph.nodes.map((node) => [node.id, node]));
  const sorted: SortedMessage[] = messages.map((message) => ({ message, path: [], outcome: null }));
  let waiting = new Map([[findStarts(graph)[0].id, sorted]]);

  while (waiting.size > 0) {
    const next = new Map<string, SortedMessage[]>();
    await Promise.all(
      [...waiting].map(async ([nodeId, group]) => {
        const node = nodes.get(nodeId)!;
        if (node.type === "outcome") {
          for (const item of group) {
            item.path.push({ nodeId, answer: null });
            item.outcome = node.text;
          }
          return;
        }
        const answers = group.map((item) => lookUp(node.text, item.message));
        const unknown = group.filter((_, index) => answers[index] === null);
        const asked = unknown.length > 0 ? await askAll(node.text, unknown.map((item) => item.message)) : [];
        group.forEach((item, index) => {
          const answer = answers[index] ?? asked[unknown.indexOf(item)];
          item.path.push({ nodeId, answer });
          const target = nextNodeId(graph, nodeId, answer);
          if (target) next.set(target, [...(next.get(target) ?? []), item]);
        });
      }),
    );
    waiting = next;
  }
  return sorted;
}
