import { mkdtempSync, rmSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { expect } from "chai";
import { Contract, ContractFactory, JsonRpcProvider, sha256, toUtf8Bytes, Wallet } from "ethers";
import { artifacts, network } from "hardhat";

import { Journal } from "../scripts/journal.js";
import { createRpcServer } from "../scripts/rpc.js";

const KEY = `0x${"11".repeat(32)}`;
const hash = (text: string) => sha256(toUtf8Bytes(text));

const running = new Set<() => Promise<unknown>>();

async function startChain(path: string, now: Date) {
  const journal = new Journal(path, now);
  const { provider } = await network.create({
    network: "local",
    override: {
      initialDate: journal.startDate,
      accounts: [{ privateKey: KEY, balance: 10n ** 24n }],
    },
  });
  await journal.replay(provider, now);
  const server = createRpcServer(provider, journal);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  const rpc = new JsonRpcProvider(`http://127.0.0.1:${port}`, 31337, {
    staticNetwork: true,
    cacheTimeout: -1,
  });
  const stop = () => {
    running.delete(stop);
    rpc.destroy();
    server.closeAllConnections();
    return new Promise((resolve) => server.close(resolve));
  };
  running.add(stop);
  return { rpc, stop };
}

describe("[NFR-AVL-003] local chain journal", () => {
  let folder: string;
  beforeEach(() => void (folder = mkdtempSync(join(tmpdir(), "journal-"))));
  afterEach(async () => {
    await Promise.all([...running].map((stop) => stop()));
    rmSync(folder, { recursive: true });
  });

  it("rebuilds the same transactions, blocks and state after two restarts", async () => {
    const path = join(folder, "journal.jsonl");
    const day = 86_400_000;
    const { abi, bytecode } = await artifacts.readArtifact("ProvenanceRegistry");

    const first = await startChain(path, new Date(Date.now() - 3 * day));
    const wallet = new Wallet(KEY, first.rpc);
    const deployed = await new ContractFactory(abi, bytecode, wallet).deploy();
    await deployed.waitForDeployment();
    const address = await deployed.getAddress();
    const registry = new Contract(address, abi, wallet);
    const sent = await registry.registerDataset(hash("d1"), hash("f1"), hash("l"), hash("o"));
    const before = await sent.wait();
    await first.stop();

    const second = await startChain(path, new Date(Date.now() - day));
    const again = new Contract(address, abi, new Wallet(KEY, second.rpc));
    const later = await (
      await again.registerDataset(hash("d2"), hash("f2"), hash("l"), hash("o"))
    ).wait();
    await second.stop();

    const third = await startChain(path, new Date());
    for (const receipt of [before, later]) {
      const found = await third.rpc.getTransactionReceipt(receipt.hash);
      expect(found?.blockNumber).to.equal(receipt.blockNumber);
      expect(found?.blockHash).to.equal(receipt.blockHash);
    }
    const reader = new Contract(address, abi, third.rpc);
    expect(await reader.fingerprintExists(hash("f1"))).to.equal(true);
    expect(await reader.fingerprintExists(hash("f2"))).to.equal(true);
    const latest = await third.rpc.getBlock("latest");
    expect(latest!.timestamp).to.be.closeTo(Math.floor(Date.now() / 1000), 5);
    await third.stop();
  });

  it("refuses methods that would bypass the journal", async () => {
    const chain = await startChain(join(folder, "journal.jsonl"), new Date());
    for (const method of ["evm_mine", "hardhat_reset", "eth_sendTransaction"]) {
      const refusal = await chain.rpc.send(method, []).catch((error: Error) => error);
      expect(String(refusal)).to.contain("is not available");
    }
    await chain.stop();
  });
});
