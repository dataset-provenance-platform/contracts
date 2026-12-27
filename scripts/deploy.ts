/** Deploy the contract once and write its address where the backend and nodes read it. */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

import { ContractFactory, JsonRpcProvider, Wallet } from "ethers";
import { artifacts } from "hardhat";

import { setting } from "./config.js";

const addressFile = setting("CONTRACT_ADDRESS_FILE", "./data/contract-address");
const provider = new JsonRpcProvider(setting("CHAIN_RPC_URL", "http://127.0.0.1:8545"));

async function isDeployed(): Promise<boolean> {
  if (!existsSync(addressFile)) return false;
  return (await provider.getCode(readFileSync(addressFile, "utf8").trim())) !== "0x";
}

if (await isDeployed()) {
  console.log(`Already deployed at ${readFileSync(addressFile, "utf8").trim()}`);
} else {
  const { abi, bytecode } = await artifacts.readArtifact("ProvenanceRegistry");
  const platform = new Wallet(setting("PLATFORM_PRIVATE_KEY"), provider);
  const contract = await new ContractFactory(abi, bytecode, platform).deploy();
  await contract.waitForDeployment();
  mkdirSync(dirname(addressFile), { recursive: true });
  writeFileSync(addressFile, await contract.getAddress());
  console.log(`Deployed at ${await contract.getAddress()}`);
}
provider.destroy();
