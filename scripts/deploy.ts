/** Deploy each contract once and write its address where the backend and nodes read it. */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

import { ContractFactory, JsonRpcProvider, Wallet } from "ethers";
import { artifacts } from "hardhat";

import { setting } from "./config.js";

const rpcUrl = setting("CHAIN_RPC_URL", "http://127.0.0.1:8545");
// Without its cache, because the second deployment needs the number of the next transaction.
const provider = new JsonRpcProvider(rpcUrl, undefined, { cacheTimeout: -1 });
const platform = new Wallet(setting("PLATFORM_PRIVATE_KEY"), provider);

/** The address of the contract, which is deployed now unless the chain already has it. */
async function deployOnce(name: string, addressFile: string, ...values: string[]) {
  if (existsSync(addressFile)) {
    const address = readFileSync(addressFile, "utf8").trim();
    if ((await provider.getCode(address)) !== "0x") {
      console.log(`${name} is already deployed at ${address}`);
      return address;
    }
  }
  const { abi, bytecode } = await artifacts.readArtifact(name);
  const contract = await new ContractFactory(abi, bytecode, platform).deploy(...values);
  await contract.waitForDeployment();
  const address = await contract.getAddress();
  mkdirSync(dirname(addressFile), { recursive: true });
  writeFileSync(addressFile, address);
  console.log(`${name} was deployed at ${address}`);
  return address;
}

const registry = await deployOnce(
  "ProvenanceRegistry",
  setting("CONTRACT_ADDRESS_FILE", "./data/contract-address"),
);
await deployOnce(
  "ModelApprovals",
  setting("MODEL_CONTRACT_ADDRESS_FILE", "./data/model-contract-address"),
  registry,
);
provider.destroy();
