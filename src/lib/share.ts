import { findProblem, type Graph, graphSchema } from "@/lib/graph";

const PREFIX = "#flow=";
const MAX_LINK = 8_000;
const MAX_JSON = 200_000;

async function readAll(stream: ReadableStream<Uint8Array>, max: number): Promise<Uint8Array> {
  const parts: number[] = [];
  const reader = stream.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return Uint8Array.from(parts);
    if (parts.length + value.length > max) {
      await reader.cancel();
      throw new Error("The flow is too big");
    }
    for (const byte of value) parts.push(byte);
  }
}

function transform(bytes: Uint8Array<ArrayBuffer>, through: CompressionStream | DecompressionStream) {
  return readAll(new Blob([bytes]).stream().pipeThrough(through), MAX_JSON);
}

function shorten(graph: Graph): Graph {
  const ids = new Map(graph.nodes.map((node, index) => [node.id, String(index + 1)]));
  return {
    nodes: graph.nodes.map((node) => ({
      ...node,
      id: ids.get(node.id)!,
      position: { x: Math.round(node.position.x), y: Math.round(node.position.y) },
    })),
    edges: graph.edges.map((edge) => ({ ...edge, source: ids.get(edge.source)!, target: ids.get(edge.target)! })),
  };
}

export function isShareHash(hash: string): boolean {
  return hash.startsWith(PREFIX);
}

export async function toShareHash(graph: Graph): Promise<string | null> {
  const json = new TextEncoder().encode(JSON.stringify(shorten(graph)));
  const bytes = await transform(json, new CompressionStream("deflate-raw"));
  const text = btoa(Array.from(bytes, (byte) => String.fromCharCode(byte)).join(""));
  const hash = PREFIX + text.replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
  return hash.length > MAX_LINK ? null : hash;
}

export async function fromShareHash(hash: string): Promise<Graph | null> {
  if (!isShareHash(hash) || hash.length > MAX_LINK) return null;
  try {
    const text = atob(hash.slice(PREFIX.length).replaceAll("-", "+").replaceAll("_", "/"));
    const bytes = Uint8Array.from(text, (character) => character.charCodeAt(0));
    const json = await transform(bytes, new DecompressionStream("deflate-raw"));
    const graph = graphSchema.parse(JSON.parse(new TextDecoder().decode(json)));
    return findProblem(graph) ? null : graph;
  } catch {
    return null;
  }
}
