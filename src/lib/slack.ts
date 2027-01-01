import { type StoredRun, SLACK_STEP } from "@/lib/run-types";

const TIMEOUT_MS = 10_000;
export const SLACK_URL = /^https:\/\/hooks\.slack\.com\/services\/[A-Za-z0-9]+\/[A-Za-z0-9]+\/[A-Za-z0-9]+$/;

export class SlackError extends Error {
  constructor(
    message: string,
    readonly canRetry: boolean,
  ) {
    super(message);
  }
}

type Block = { type: string; text?: object; elements?: object[] };
export type SlackMessage = { text: string; blocks?: Block[] };

export async function postToSlack(url: string, message: SlackMessage) {
  if (!SLACK_URL.test(url)) throw new SlackError("That is not a Slack webhook address", false);
  let response: Response;
  try {
    response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(message),
      redirect: "error",
      cache: "no-store",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    throw new SlackError("Could not reach Slack", true);
  }
  if (response.ok) return;
  if (response.status === 429 || response.status >= 500) {
    throw new SlackError(`Slack returned HTTP ${response.status}`, true);
  }
  throw new SlackError("Slack did not accept this webhook address. Connect it again with a new one.", false);
}

function escape(text: string) {
  return text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

function plain(text: string) {
  return { type: "plain_text", text, emoji: false };
}

export function findOutcome(run: StoredRun): string | null {
  const last = run.steps.find((step) => step.nodeId !== SLACK_STEP && step.status === "done" && step.answer === null);
  return last?.text ?? null;
}

export function toSlackMessage(run: StoredRun, problem: string | null = null): SlackMessage {
  const outcome = problem ? null : findOutcome(run);
  const title = outcome ? `For: ${outcome}` : "Needs a person: Usher could not sort this message";
  const answers = run.steps.filter((step) => step.answer).map((step) => `${step.text} ${step.answer}`);
  const reason = outcome ? null : (problem ?? run.result);
  const notes = [run.sender && `From ${run.sender}`, ...answers, reason].filter((note) => typeof note === "string");
  return {
    text: escape(`${title}\n${run.message}`),
    blocks: [
      { type: "header", text: plain(title.slice(0, 150)) },
      { type: "section", text: plain(run.message) },
      ...(notes.length > 0 ? [{ type: "context", elements: [plain(notes.join("\n").slice(0, 2000))] }] : []),
    ],
  };
}
