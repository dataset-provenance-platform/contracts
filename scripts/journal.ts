import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

/** The part of a Hardhat provider that the journal needs. */
export interface Provider {
  request(call: { method: string; params?: unknown[] }): Promise<unknown>;
}

/** A block on the local chain: one signed transaction, or none for a clock update. */
interface Entry {
  timestamp: number;
  transaction?: string;
}

const toHex = (value: number) => `0x${value.toString(16)}`;

/**
 * Keeps the local chain across restarts.
 *
 * The Hardhat network lives in memory. Every signed transaction is therefore appended to a
 * file with its block time. Replaying the file from the same start date rebuilds the same
 * blocks, so transaction hashes, block numbers and contract state do not change.
 */
export class Journal {
  readonly startDate: Date;
  readonly #path: string;
  readonly #entries: Entry[];

  constructor(path: string, now = new Date()) {
    this.#path = path;
    if (!existsSync(path)) {
      mkdirSync(dirname(path), { recursive: true });
      const startDate = new Date(Math.floor(now.getTime() / 1000) * 1000);
      writeFileSync(path, `${JSON.stringify({ startDate })}\n`, { mode: 0o600 });
    }
    const [header, ...entries] = readFileSync(path, "utf8")
      .split("\n")
      .filter(Boolean)
      .map((line) => JSON.parse(line));
    this.startDate = new Date(header.startDate);
    this.#entries = entries;
  }

  /** Rebuild the chain, then move its clock to the present. Returns the replayed blocks. */
  async replay(provider: Provider, now = new Date()): Promise<number> {
    for (const entry of this.#entries) await this.#apply(provider, entry);
    const latest = await this.#latestTimestamp(provider);
    const current = Math.floor(now.getTime() / 1000);
    if (current > latest) {
      const entry = { timestamp: current };
      await this.#apply(provider, entry);
      this.#append(entry);
    }
    return this.#entries.length;
  }

  /** Send a new signed transaction and remember it once it is in a block. */
  async send(provider: Provider, transaction: string): Promise<unknown> {
    const hash = await provider.request({
      method: "eth_sendRawTransaction",
      params: [transaction],
    });
    this.#append({ timestamp: await this.#latestTimestamp(provider), transaction });
    return hash;
  }

  async #apply(provider: Provider, { timestamp, transaction }: Entry): Promise<void> {
    await provider.request({
      method: "evm_setNextBlockTimestamp",
      params: [toHex(timestamp)],
    });
    await provider.request(
      transaction
        ? { method: "eth_sendRawTransaction", params: [transaction] }
        : { method: "evm_mine" },
    );
  }

  async #latestTimestamp(provider: Provider): Promise<number> {
    const block = await provider.request({
      method: "eth_getBlockByNumber",
      params: ["latest", false],
    });
    return Number((block as { timestamp: string }).timestamp);
  }

  #append(entry: Entry): void {
    this.#entries.push(entry);
    appendFileSync(this.#path, `${JSON.stringify(entry)}\n`);
  }
}
