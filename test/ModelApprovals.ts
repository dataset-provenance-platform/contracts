import { expect } from "chai";
import { sha256, toUtf8Bytes, ZeroHash } from "ethers";
import { network } from "hardhat";

const { ethers, networkHelpers } = await network.create();

const hash = (text: string) => sha256(toUtf8Bytes(text));
const [DATASET, LICENSE, OWNER] = ["dataset-1", "license-1", "OWN-7K2Q9D"].map(hash);
const RESEARCHER = hash("RES-4M8XPA");
const REQUEST = hash("request-1");
const MODEL = hash("model package 1");
const DAY = 24 * 60 * 60;

const Access = { Approved: 1, Revoked: 3 };
const Model = { Approved: 1, Rejected: 2 };

async function deploy() {
  const [platform, stranger] = await ethers.getSigners();
  const registry = await ethers.deployContract("ProvenanceRegistry");
  const models = await ethers.deployContract("ModelApprovals", [await registry.getAddress()]);
  await registry.registerDataset(DATASET, hash("fingerprint-1"), LICENSE, OWNER);
  return { registry, models, platform, stranger };
}

async function withAccess() {
  const context = await deploy();
  const expiresAt = (await networkHelpers.time.latest()) + 30 * DAY;
  await context.registry.recordDecision(
    REQUEST, DATASET, RESEARCHER, Access.Approved, LICENSE, expiresAt,
  );
  return { ...context, expiresAt };
}

async function withModel() {
  const context = await withAccess();
  await context.models.recordModelDecision(REQUEST, MODEL, Model.Approved);
  return context;
}

describe("ModelApprovals", () => {
  it("[OM-11] records an approval of exactly one model for one request", async () => {
    const { models } = await networkHelpers.loadFixture(withAccess);
    expect(await models.isModelApproved(REQUEST, MODEL)).to.equal(false);
    await expect(models.recordModelDecision(REQUEST, MODEL, Model.Approved))
      .to.emit(models, "ModelDecided")
      .withArgs(REQUEST, MODEL, Model.Approved);
    expect(await models.isModelApproved(REQUEST, MODEL)).to.equal(true);
    expect(await models.isModelApproved(REQUEST, hash("other package"))).to.equal(false);
    expect(await models.isModelApproved(hash("other request"), MODEL)).to.equal(false);
  });

  it("[OM-11] records a rejection, also after an approval", async () => {
    const { models } = await networkHelpers.loadFixture(withModel);
    await expect(models.recordModelDecision(REQUEST, MODEL, Model.Rejected))
      .to.emit(models, "ModelDecided")
      .withArgs(REQUEST, MODEL, Model.Rejected);
    expect(await models.isModelApproved(REQUEST, MODEL)).to.equal(false);
  });

  it("[OM-12] ends with the access period", async () => {
    const { models, expiresAt } = await networkHelpers.loadFixture(withModel);
    await networkHelpers.time.increaseTo(expiresAt);
    expect(await models.isModelApproved(REQUEST, MODEL)).to.equal(false);
  });

  it("[OM-12] ends when the owner revokes the access", async () => {
    const { registry, models } = await networkHelpers.loadFixture(withModel);
    await registry.recordDecision(REQUEST, DATASET, RESEARCHER, Access.Revoked, LICENSE, 0);
    expect(await models.isModelApproved(REQUEST, MODEL)).to.equal(false);
  });

  it("[OM-12] approves no model without an approved access", async () => {
    const { models } = await networkHelpers.loadFixture(deploy);
    await expect(models.recordModelDecision(REQUEST, MODEL, Model.Approved))
      .to.be.revertedWithCustomError(models, "AccessNotApproved")
      .withArgs(REQUEST);
    await models.recordModelDecision(REQUEST, MODEL, Model.Rejected);
  });

  it("refuses empty values", async () => {
    const { models } = await networkHelpers.loadFixture(withAccess);
    for (const [request, model, decision] of [
      [ZeroHash, MODEL, Model.Approved],
      [REQUEST, ZeroHash, Model.Approved],
      [REQUEST, MODEL, 0],
    ] as const) {
      await expect(models.recordModelDecision(request, model, decision))
        .to.be.revertedWithCustomError(models, "InvalidValue");
    }
  });

  it("lets only the platform account of the registry decide", async () => {
    const { registry, models, platform, stranger } = await networkHelpers.loadFixture(withAccess);
    expect(await models.platform()).to.equal(platform.address);
    expect(await models.registry()).to.equal(await registry.getAddress());
    await expect(models.connect(stranger).recordModelDecision(REQUEST, MODEL, Model.Approved))
      .to.be.revertedWithCustomError(models, "NotPlatform");
  });
});
