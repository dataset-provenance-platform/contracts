/** Run the local development chain and keep it across restarts. */
import { join } from "node:path";

import { network } from "hardhat";

import { setting } from "./config.js";
import { Journal } from "./journal.js";
import { createRpcServer } from "./rpc.js";

const journal = new Journal(join(setting("CHAIN_DATA_DIR", "./data"), "journal.jsonl"));
const { provider } = await network.create({
  network: "local",
  override: {
    initialDate: journal.startDate,
    // The platform account pays for gas with local test funds that have no value.
    accounts: [{ privateKey: setting("PLATFORM_PRIVATE_KEY"), balance: 10n ** 24n }],
  },
});
const blocks = await journal.replay(provider);

const host = setting("CHAIN_HOST", "127.0.0.1");
const port = Number(setting("CHAIN_PORT", "8545"));
const server = createRpcServer(provider, journal);
server.listen(port, host, () => {
  console.log(`Local chain ready at http://${host}:${port} with ${blocks} stored blocks`);
});

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, () => server.close(() => process.exit(0)));
}
