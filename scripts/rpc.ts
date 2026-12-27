import { createServer, type Server } from "node:http";

import type { Journal, Provider } from "./journal.js";

interface Call {
  id: number | string | null;
  method: string;
  params?: unknown[];
}

const MAX_BODY_BYTES = 1_000_000;
// Methods that change the chain outside the journal would be lost on restart.
const READ_METHODS = /^(eth_(?!send|sign)|net_|web3_)/;

/** Serve JSON-RPC over HTTP: reads go to the provider, writes go through the journal. */
export function createRpcServer(provider: Provider, journal: Journal): Server {
  let queue: Promise<unknown> = Promise.resolve();

  async function run(method: string, params: unknown[]): Promise<unknown> {
    if (method === "eth_sendRawTransaction") {
      // One write at a time keeps the journal in block order.
      const write = queue.then(() => journal.send(provider, String(params[0])));
      queue = write.catch(() => undefined);
      return write;
    }
    if (!READ_METHODS.test(method)) {
      throw Object.assign(new Error(`${method} is not available`), { code: -32601 });
    }
    return provider.request({ method, params });
  }

  async function answer({ id, method, params = [] }: Call) {
    try {
      return { jsonrpc: "2.0", id, result: await run(method, params) };
    } catch (cause) {
      const { code = -32603, message, data } = cause as {
        code?: number;
        message: string;
        data?: unknown;
      };
      return { jsonrpc: "2.0", id, error: { code, message, data } };
    }
  }

  return createServer(async (request, response) => {
    const chunks: Buffer[] = [];
    let size = 0;
    for await (const chunk of request) {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) return void response.writeHead(413).end();
      chunks.push(chunk);
    }
    try {
      const body: Call | Call[] = JSON.parse(Buffer.concat(chunks).toString("utf8"));
      const result = Array.isArray(body) ? await Promise.all(body.map(answer)) : await answer(body);
      response.writeHead(200, { "content-type": "application/json" });
      response.end(JSON.stringify(result));
    } catch {
      response.writeHead(400).end();
    }
  });
}
