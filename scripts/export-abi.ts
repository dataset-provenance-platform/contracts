/** Copy the contract interface to the services that call it. */
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";

import { artifacts } from "hardhat";

const targets = [
  "abi/ProvenanceRegistry.json",
  "../api/app/integrations/provenance_registry.abi.json",
  "../federated-learning/node_agent/provenance_registry.abi.json",
];

const { abi } = await artifacts.readArtifact("ProvenanceRegistry");
for (const target of targets.map((path) => resolve(path))) {
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, `${JSON.stringify(abi, null, 2)}\n`);
  console.log(`Wrote ${target}`);
}
