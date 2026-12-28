/** Copy the contract interfaces to the services that call them. */
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";

import { artifacts } from "hardhat";

const contracts = {
  ProvenanceRegistry: "provenance_registry.abi.json",
  ModelApprovals: "model_approvals.abi.json",
};

for (const [name, file] of Object.entries(contracts)) {
  const { abi } = await artifacts.readArtifact(name);
  const targets = [
    `abi/${name}.json`,
    `../api/app/integrations/${file}`,
    `../federated-learning/node_agent/${file}`,
  ];
  for (const target of targets.map((path) => resolve(path))) {
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, `${JSON.stringify(abi, null, 2)}\n`);
    console.log(`Wrote ${target}`);
  }
}
