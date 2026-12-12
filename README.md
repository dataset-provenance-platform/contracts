# contracts

Smart contracts for the **Dataset Provenance & Licensing Platform**.

The blockchain is used as a tamper-evident audit layer, not as a general-purpose database.

## What the contracts record

- Dataset identifiers and SHA-256 metadata fingerprints
- License references and permission state
- Owner approval and rejection decisions
- Selected training events

They also **reject a dataset whose fingerprint already exists**, so a duplicate cannot be recorded on-chain. Raw datasets, personal records, and private keys are never written to the chain.

## Tech stack

- Solidity
- Hardhat (local development and automated tests)
- Ethers.js (application integration)
- Local development blockchain; optionally an Ethereum-compatible **Sepolia** test network for demonstration (non-production, test assets only)

## Getting started (planned)

Implementation is in progress. Intended steps:

```bash
npm install
npx hardhat test
npx hardhat node
```

Development accounts and signing keys stay in local environment files, excluded from version control. No production keys or mainnet deployment.

---

Part of the [Dataset Provenance & Licensing Platform](https://github.com/dataset-provenance-platform).
Team: Abel Guta, Derartu Nigatu, Eden Zewdu, Henok Asaye, Hermela Andargie, Lensa Yadesa · Advisor: Dr. Elfelious Getachew · School of Information and Technology Engineering, Addis Ababa University.
