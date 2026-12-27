import { expect } from "chai";
import { sha256, toUtf8Bytes, ZeroHash } from "ethers";
import { network } from "hardhat";

const { ethers, networkHelpers } = await network.create();

const hash = (text: string) => sha256(toUtf8Bytes(text));
const DATASET = hash("dataset-1");
const OTHER_DATASET = hash("dataset-2");
const FINGERPRINT = hash("fingerprint-1");
const LICENSE = hash("license-1");
const OWNER = hash("OWN-7K2Q9D");
const RESEARCHER = hash("RES-4M8XPA");
const REQUEST = hash("request-1");
const JOB = hash("job-1");
const DAY = 24 * 60 * 60;

const Status = { Active: 1, Withdrawn: 2 };
const Decision = { Approved: 1, Rejected: 2, Revoked: 3, Closed: 4 };
const JobEvent = { Started: 1, Completed: 2, Failed: 3, Cancelled: 4 };

async function deploy() {
  const [platform, stranger] = await ethers.getSigners();
  const registry = await ethers.deployContract("ProvenanceRegistry");
  return { registry, platform, stranger };
}

async function withDataset() {
  const context = await deploy();
  await context.registry.registerDataset(DATASET, FINGERPRINT, LICENSE, OWNER);
  return context;
}

async function withApproval() {
  const context = await withDataset();
  const expiresAt = (await networkHelpers.time.latest()) + 30 * DAY;
  await context.registry.recordDecision(
    REQUEST, DATASET, RESEARCHER, Decision.Approved, LICENSE, expiresAt,
  );
  return { ...context, expiresAt };
}

describe("ProvenanceRegistry", () => {
  describe("[FR-068] dataset registration and versions", () => {
    it("stores version 1 and emits DatasetRegistered", async () => {
      const { registry } = await networkHelpers.loadFixture(deploy);
      await expect(registry.registerDataset(DATASET, FINGERPRINT, LICENSE, OWNER))
        .to.emit(registry, "DatasetRegistered")
        .withArgs(DATASET, FINGERPRINT, LICENSE, OWNER);
      expect(await registry.getDataset(DATASET)).to.deep.equal([FINGERPRINT, LICENSE, 1n, 1n]);
      expect(await registry.fingerprintExists(FINGERPRINT)).to.equal(true);
      expect(await registry.fingerprintExists(hash("unknown"))).to.equal(false);
    });

    it("[FR-034a] rejects a fingerprint that is already stored", async () => {
      const { registry } = await networkHelpers.loadFixture(withDataset);
      await expect(registry.registerDataset(OTHER_DATASET, FINGERPRINT, LICENSE, OWNER))
        .to.be.revertedWithCustomError(registry, "DuplicateFingerprint")
        .withArgs(FINGERPRINT);
    });

    it("[FR-034a] rejects a version whose fingerprint belongs to another dataset", async () => {
      const { registry } = await networkHelpers.loadFixture(withDataset);
      await registry.registerDataset(OTHER_DATASET, hash("fingerprint-2"), LICENSE, OWNER);
      await expect(
        registry.recordVersion(OTHER_DATASET, FINGERPRINT, LICENSE, 2),
      ).to.be.revertedWithCustomError(registry, "DuplicateFingerprint");
    });

    it("[FR-025] records a version with a new fingerprint and license", async () => {
      const { registry } = await networkHelpers.loadFixture(withDataset);
      const [fingerprint, license] = [hash("fingerprint-1b"), hash("license-2")];
      await expect(registry.recordVersion(DATASET, fingerprint, license, 2))
        .to.emit(registry, "DatasetVersioned")
        .withArgs(DATASET, fingerprint, license, 2);
      expect(await registry.getDataset(DATASET)).to.deep.equal([fingerprint, license, 2n, 1n]);
      expect(await registry.fingerprintExists(FINGERPRINT)).to.equal(true);
    });

    it("[FR-049] accepts a license-only change with the same fingerprint", async () => {
      const { registry } = await networkHelpers.loadFixture(withDataset);
      await registry.recordVersion(DATASET, FINGERPRINT, hash("license-2"), 2);
      expect((await registry.getDataset(DATASET)).licenseRef).to.equal(hash("license-2"));
    });

    it("rejects unknown datasets, repeated IDs, empty values and skipped versions", async () => {
      const { registry } = await networkHelpers.loadFixture(withDataset);
      const fingerprint = hash("fingerprint-2");
      await expect(registry.recordVersion(OTHER_DATASET, fingerprint, LICENSE, 2))
        .to.be.revertedWithCustomError(registry, "UnknownDataset");
      await expect(registry.getDataset(OTHER_DATASET))
        .to.be.revertedWithCustomError(registry, "UnknownDataset");
      await expect(registry.registerDataset(DATASET, fingerprint, LICENSE, OWNER))
        .to.be.revertedWithCustomError(registry, "DatasetAlreadyRegistered");
      await expect(registry.registerDataset(ZeroHash, fingerprint, LICENSE, OWNER))
        .to.be.revertedWithCustomError(registry, "InvalidValue");
      await expect(registry.recordVersion(DATASET, ZeroHash, LICENSE, 2))
        .to.be.revertedWithCustomError(registry, "InvalidValue");
      await expect(registry.recordVersion(DATASET, fingerprint, LICENSE, 3))
        .to.be.revertedWithCustomError(registry, "UnexpectedVersion")
        .withArgs(2, 3);
    });

    it("[FR-027a] records status changes", async () => {
      const { registry } = await networkHelpers.loadFixture(withDataset);
      await expect(registry.setDatasetStatus(DATASET, Status.Withdrawn))
        .to.emit(registry, "DatasetStatusChanged")
        .withArgs(DATASET, Status.Withdrawn);
      await expect(registry.setDatasetStatus(DATASET, 0))
        .to.be.revertedWithCustomError(registry, "InvalidValue");
    });
  });

  describe("[FR-063] access decisions", () => {
    it("emits AccessDecision and approves until the expiry time [NFR-MNT-006]", async () => {
      const { registry, expiresAt } = await networkHelpers.loadFixture(withApproval);
      expect(await registry.isApproved(REQUEST)).to.equal(true);
      await networkHelpers.time.increaseTo(expiresAt);
      expect(await registry.isApproved(REQUEST)).to.equal(false);
    });

    for (const name of ["Rejected", "Revoked", "Closed"] as const) {
      it(`is not approved once the latest decision is ${name}`, async () => {
        const { registry } = await networkHelpers.loadFixture(withApproval);
        await expect(
          registry.recordDecision(REQUEST, DATASET, RESEARCHER, Decision[name], LICENSE, 0),
        )
          .to.emit(registry, "AccessDecision")
          .withArgs(REQUEST, DATASET, RESEARCHER, Decision[name], LICENSE, 0);
        expect(await registry.isApproved(REQUEST)).to.equal(false);
      });
    }

    it("is not approved while the dataset is Withdrawn", async () => {
      const { registry } = await networkHelpers.loadFixture(withApproval);
      await registry.setDatasetStatus(DATASET, Status.Withdrawn);
      expect(await registry.isApproved(REQUEST)).to.equal(false);
      await registry.setDatasetStatus(DATASET, Status.Active);
      expect(await registry.isApproved(REQUEST)).to.equal(true);
    });

    it("is not approved for an unknown request", async () => {
      const { registry } = await networkHelpers.loadFixture(deploy);
      expect(await registry.isApproved(REQUEST)).to.equal(false);
    });

    it("rejects inconsistent decisions", async () => {
      const { registry, expiresAt } = await networkHelpers.loadFixture(withApproval);
      await registry.registerDataset(OTHER_DATASET, hash("fingerprint-2"), LICENSE, OWNER);
      const attempts: [string, string, number, number][] = [
        [REQUEST, DATASET, 0, 0],
        [REQUEST, DATASET, Decision.Approved, 0],
        [REQUEST, DATASET, Decision.Rejected, expiresAt],
        [REQUEST, OTHER_DATASET, Decision.Closed, 0],
        [ZeroHash, DATASET, Decision.Closed, 0],
      ];
      for (const [request, dataset, decision, expiry] of attempts) {
        await expect(
          registry.recordDecision(request, dataset, RESEARCHER, decision, LICENSE, expiry),
        ).to.be.revertedWithCustomError(registry, "InvalidValue");
      }
      await expect(
        registry.recordDecision(REQUEST, hash("none"), RESEARCHER, Decision.Closed, LICENSE, 0),
      ).to.be.revertedWithCustomError(registry, "UnknownDataset");
    });
  });

  describe("[FR-084] job events", () => {
    it("records start and end, with a result hash only when Completed", async () => {
      const { registry } = await networkHelpers.loadFixture(withApproval);
      const result = hash("model-file");
      await expect(registry.recordJobEvent(JOB, REQUEST, JobEvent.Started, ZeroHash))
        .to.emit(registry, "JobEvent")
        .withArgs(JOB, REQUEST, JobEvent.Started, ZeroHash);
      await expect(registry.recordJobEvent(JOB, REQUEST, JobEvent.Completed, result))
        .to.emit(registry, "JobEvent")
        .withArgs(JOB, REQUEST, JobEvent.Completed, result);
      for (const [event, resultHash] of [
        [0, ZeroHash],
        [JobEvent.Completed, ZeroHash],
        [JobEvent.Failed, result],
      ] as const) {
        await expect(registry.recordJobEvent(JOB, REQUEST, event, resultHash))
          .to.be.revertedWithCustomError(registry, "InvalidValue");
      }
      await expect(registry.recordJobEvent(JOB, hash("none"), JobEvent.Started, ZeroHash))
        .to.be.revertedWithCustomError(registry, "UnknownRequest");
    });
  });

  it("lets only the platform account change state", async () => {
    const { registry, platform, stranger } = await networkHelpers.loadFixture(withApproval);
    expect(await registry.platform()).to.equal(platform.address);
    const outsider = registry.connect(stranger);
    const calls = [
      outsider.registerDataset(OTHER_DATASET, hash("f"), LICENSE, OWNER),
      outsider.recordVersion(DATASET, hash("f"), LICENSE, 2),
      outsider.setDatasetStatus(DATASET, Status.Withdrawn),
      outsider.recordDecision(REQUEST, DATASET, RESEARCHER, Decision.Closed, LICENSE, 0),
      outsider.recordJobEvent(JOB, REQUEST, JobEvent.Started, ZeroHash),
    ];
    for (const call of calls) {
      await expect(call).to.be.revertedWithCustomError(registry, "NotPlatform");
    }
  });

  it("[INV-01] cannot receive money", async () => {
    const { registry, platform } = await networkHelpers.loadFixture(deploy);
    await expect(platform.sendTransaction({ to: await registry.getAddress(), value: 1n }))
      .to.be.revert(ethers);
  });
});
