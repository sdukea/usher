import { spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { createServer } from "node:http";
import { parseEnv } from "node:util";

const port = process.env.PORT || "3000";
const readJson = (file) => JSON.parse(readFileSync(new URL(file, import.meta.url), "utf8"));
const flow = readJson("./demo-flow.json");
const answers = { ...readJson("../src/lib/saved-answers.json"), ...flow.answers };

function findReply({ question, message, messages, description }) {
  if (description) return description.trim() === flow.description ? JSON.stringify(flow.reply) : null;
  const known = answers[question] ?? {};
  if (message) return known[message] ?? null;
  const replies = Object.entries(messages).map(([number, text]) => [number, known[text]]);
  return replies.every(([, answer]) => answer) ? JSON.stringify(Object.fromEntries(replies)) : null;
}

const countTokens = (text) => Math.ceil(text.length / 4);

function startSavedAnswers() {
  const server = createServer(async (request, response) => {
    let body = "";
    for await (const chunk of request) body += chunk;
    const { messages } = JSON.parse(body);
    const content = findReply(JSON.parse(messages[1].content));
    response.setHeader("Content-Type", "application/json");
    if (content === null) {
      console.log("\nThe demo only has answers for the sample messages and the bakery example. Set up .env.local to use your own.\n");
      response.statusCode = 404;
      response.end(JSON.stringify({ error: { message: "No saved answer" } }));
      return;
    }
    const input = messages.reduce((total, message) => total + countTokens(message.content), 0);
    const output = countTokens(content);
    response.end(
      JSON.stringify({
        choices: [{ index: 0, finish_reason: "stop", message: { role: "assistant", content } }],
        usage: { prompt_tokens: input, completion_tokens: output, total_tokens: input + output },
      }),
    );
  });
  return new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve(server.address().port)));
}

const settings = existsSync(".env.local") ? parseEnv(readFileSync(".env.local", "utf8")) : {};
const env = { ...process.env, INNGEST_DEV: "1" };
if (!(process.env.LLM_BASE_URL || settings.LLM_BASE_URL)) {
  env.LLM_BASE_URL = `http://127.0.0.1:${await startSavedAnswers()}/v1`;
  env.LLM_API_KEY = "demo";
  env.LLM_MODEL = "saved-answers";
  console.log("No AI is set up, so this demo uses answers saved from qwen3.5.");
}

const children = [];
let stopping = false;

function stop(code) {
  if (stopping) return;
  stopping = true;
  for (const child of children) child.kill();
  process.exitCode = code;
  setTimeout(() => process.exit(), 1000);
}

function start(name, command, args, stdio) {
  const child = spawn(command, args, { env, stdio });
  let output = "";
  for (const stream of [child.stdout, child.stderr]) {
    stream?.on("data", (data) => {
      output = (output + data).slice(-2000);
    });
  }
  child.on("error", (error) => {
    console.error(`${name} could not start: ${error.message}`);
    stop(1);
  });
  child.on("exit", (code) => {
    if (!stopping) console.error(`${name} stopped.\n${output}`);
    stop(code ?? 1);
  });
  children.push(child);
}

process.on("SIGINT", () => stop(0));
process.on("SIGTERM", () => stop(0));

const url = `http://localhost:${port}`;
start("Next.js", process.execPath, ["node_modules/next/dist/bin/next", "dev", "-p", port], "inherit");
start("Inngest", "node_modules/inngest-cli/bin/inngest", ["dev", "--no-discovery", "-u", `${url}/api/inngest`], "pipe");
console.log(`When it says Ready, open ${url}. Press Ctrl+C to stop.\n`);
