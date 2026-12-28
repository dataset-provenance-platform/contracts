# contracts

Smart contracts for the **Dataset Provenance & Licensing Platform**.

The blockchain is used as a tamper-evident audit layer, not as a general-purpose database.

## What the contracts record

- Dataset identifiers and SHA-256 metadata fingerprints
- License references and permission state
- Owner approval and rejection decisions
- Selected training events
- Owner decisions about models that researchers designed themselves, by the SHA-256 fingerprint of the model

They also **reject a dataset whose fingerprint already exists**, so a duplicate cannot be recorded on-chain. Raw datasets, personal records, and private keys are never written to the chain.

## Tech stack

- Solidity
- Hardhat 3 (local development and automated tests)
- Ethers.js (scripts and tests)
- Local development blockchain; optionally an Ethereum-compatible **Sepolia** test network for demonstration (non-production, test assets only)

## Getting started

You need Node.js 22.13 or newer.

```bash
npm ci
npm test                 # or: npm run coverage
cp .env.example .env     # and set PLATFORM_PRIVATE_KEY to a random test key
npm run chain            # local chain on http://127.0.0.1:8545
npm run deploy           # in a second terminal; does nothing if already deployed
```

`npm run chain` starts Hardhat's local network (chain ID 31337) behind a small JSON-RPC server. It
writes every transaction to a journal in `data/` and replays it at the next start, so hashes, block
numbers and block times survive a restart. Delete `data/` to begin with an empty chain.

After changing a contract, run `npm run export-abi`: the backend and the nodes use those files.

## Structure

| Path | Content |
|---|---|
| `contracts/ProvenanceRegistry.sol` | Datasets, access decisions and job events. Only the platform account can write |
| `contracts/ModelApprovals.sol` | Decisions about researchers' own models. An approval counts only while the access itself is approved in the registry |
| `scripts/chain.ts`, `journal.ts`, `rpc.ts` | The local chain that keeps its history |
| `scripts/deploy.ts` | Deploys each contract once and writes its address to a file |
| `test/` | Contract rules, access control, expiry and restart tests |

Development accounts and signing keys stay in local environment files, excluded from version
control. No production keys or mainnet deployment.

---

Part of the [Dataset Provenance & Licensing Platform](https://github.com/dataset-provenance-platform).
Team: Abel Guta, Derartu Nigatu, Eden Zewdu, Henok Asaye, Hermela Andargie, Lensa Yadesa · Advisor: Dr. Elfelious Getachew · School of Information and Technology Engineering, Addis Ababa University.
