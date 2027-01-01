import { NonRetriableError, RetryAfterError } from "inngest";
import OpenAI from "openai";

import { inngest } from "@/inngest/client";
import { askModel, parseAnswer } from "@/lib/ask-model";
import { loadConnection } from "@/lib/connection-store";
import { type Answer, type GraphNode, nextNodeId } from "@/lib/graph";
import { takeQuestion } from "@/lib/limits";
import { loadRun, updateRun } from "@/lib/run-store";
import { type RunStep, SLACK_STEP } from "@/lib/run-types";
import { postToSlack, SlackError, toSlackMessage } from "@/lib/slack";

const RETRIES = 2;

function toStepError(error: unknown): Error {
  if (error instanceof SlackError && error.canRetry) return new RetryAfterError(error.message, "5s");
  if (error instanceof OpenAI.APIConnectionTimeoutError) {
    return new RetryAfterError("The model took too long to answer", "2s");
  }
  if (error instanceof OpenAI.APIConnectionError) {
    return new RetryAfterError("Could not reach the model", "2s");
  }
  if (error instanceof OpenAI.APIError) {
    const message = `The model provider returned HTTP ${error.status}`;
    if (error.status === 429) return new RetryAfterError(message, "10s");
    if (error.status && error.status >= 500) return new RetryAfterError(message, "2s");
    return new NonRetriableError(message);
  }
  return new NonRetriableError(error instanceof Error ? error.message : "Unknown error");
}

async function saveStep(runId: string, node: Pick<GraphNode, "id" | "text">, change: Partial<RunStep>) {
  await updateRun(runId, (run) => {
    run.status = "running";
    let step = run.steps.find((step) => step.nodeId === node.id);
    if (!step) {
      step = {
        nodeId: node.id,
        text: node.text,
        status: "running",
        attempts: 0,
        answer: null,
        error: null,
        startedAt: new Date().toISOString(),
        finishedAt: null,
      };
      run.steps.push(step);
    }
    Object.assign(step, change);
  });
}

async function runNode(
  { runId, client, message }: { runId: string; client: string; message: string },
  node: GraphNode,
  attempt: number,
): Promise<Answer | null> {
  await saveStep(runId, node, { status: "running", attempts: attempt + 1 });

  let answer: Answer | null = null;
  if (node.type === "question") {
    const limitReached = await takeQuestion(client);
    if (limitReached) throw new NonRetriableError(limitReached);
    try {
      const text = await askModel(node.text, message);
      answer = parseAnswer(text);
      if (!answer) throw new RetryAfterError("The model did not answer YES or NO", "1s");
    } catch (cause) {
      const error = cause instanceof RetryAfterError ? cause : toStepError(cause);
      await saveStep(runId, node, { status: "retrying", error: error.message });
      throw error;
    }
  }

  await saveStep(runId, node, {
    status: "done",
    answer,
    error: null,
    finishedAt: new Date().toISOString(),
  });
  return answer;
}

async function deliver(runId: string, problem: string | null = null) {
  const run = await loadRun(runId);
  const connection = run?.connectionId ? await loadConnection(run.connectionId) : null;
  if (!run || !connection) throw new SlackError("This flow is not connected to Slack any more", false);
  await postToSlack(connection.slackUrl, toSlackMessage(run, problem));
}

async function runDelivery(runId: string, result: string, attempt: number) {
  const node = { id: SLACK_STEP, text: "Send to Slack" };
  await saveStep(runId, node, { status: "running", attempts: attempt + 1 });
  await updateRun(runId, (run) => {
    run.result = result;
  });
  try {
    await deliver(runId);
  } catch (cause) {
    const error = toStepError(cause);
    await saveStep(runId, node, { status: "retrying", error: error.message });
    throw error;
  }
  await saveStep(runId, node, { status: "done", error: null, finishedAt: new Date().toISOString() });
}

export const runWorkflow = inngest.createFunction(
  {
    id: "run-workflow",
    triggers: [{ event: "workflow/run.requested" }],
    retries: RETRIES,
    onFailure: async ({ event, error, step }) => {
      const runId: string = event.data.event.data.runId;
      const run = await updateRun(runId, (run) => {
        const now = new Date().toISOString();
        run.status = "failed";
        run.error = error.message;
        run.finishedAt = now;
        for (const step of run.steps) {
          if (step.status !== "done") Object.assign(step, { status: "failed", finishedAt: now });
        }
      });
      if (run.connectionId && !run.steps.some((step) => step.nodeId === SLACK_STEP)) {
        await step.run("send-unsorted", async () => {
          await deliver(runId, error.message).catch((cause) => {
            throw toStepError(cause);
          });
        });
      }
    },
  },
  async ({ event, step, attempt }) => {
    const runId: string = event.data.runId;
    const { client, graph, message, startNodeId, connectionId, earlierResult } = await step.run("load-run", async () => {
      const run = await loadRun(runId);
      if (!run) throw new NonRetriableError(`Run ${runId} not found`);
      const { client, graph, message, startNodeId, connectionId, result } = run;
      return { client, graph, message, startNodeId, connectionId, earlierResult: result };
    });

    const nodes = new Map(graph.nodes.map((node) => [node.id, node]));
    let node = nodes.get(startNodeId);
    let result = earlierResult ?? "";
    while (node) {
      const current: GraphNode = node;
      const answer: Answer | null = await step.run({ id: `node-${current.id}`, name: current.text }, () =>
        runNode({ runId, client, message }, current, attempt),
      );
      if (answer === null) {
        result = current.text;
        break;
      }
      const nextId = nextNodeId(graph, current.id, answer);
      if (nextId === null) result = `Stopped: "${current.text}" has no ${answer} path`;
      node = nextId === null ? undefined : nodes.get(nextId);
    }

    if (connectionId) {
      await step.run({ id: "send-to-slack", name: "Send to Slack" }, () => runDelivery(runId, result, attempt));
    }

    await step.run("finish-run", async () => {
      await updateRun(runId, (run) => {
        run.status = "completed";
        run.result = result;
        run.finishedAt = new Date().toISOString();
      });
    });
    return { result };
  },
);
