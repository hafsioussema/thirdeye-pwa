import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { network } from "hardhat";
import { concat, getContractAddress, keccak256, sha256, toHex, zeroAddress, zeroHash, type Address, type Hex, type WalletClient } from "viem";

const { viem } = await network.create();
const publicClient = await viem.getPublicClient();
const [app, brand, hypermarket, stranger] = await viem.getWalletClients();

/** The app's contract id becomes a bytes32 key; the PDF becomes its SHA-256. */
const idOf = (mongoId: string) => keccak256(toHex(mongoId));
const pdfHash = (text: string) => sha256(toHex(text));

/** Same computation as the app (src/lib/campaigns/agreement.ts): EIP-1167 clone at a CREATE2 address. */
const predict = (factory: Address, implementation: Address, salt: Hex) =>
  getContractAddress({
    opcode: "CREATE2",
    from: factory,
    salt,
    bytecode: concat(["0x3d602d80600a3d3981f3363d3d373d3d3d363d73", implementation, "0x5af43d82803e903d91602b57fd5bf3"]),
  });

/** What a party's wallet signs (EIP-712): this agreement, for exactly this document, on this rental's contract. */
async function signAgreement(wallet: WalletClient, verifyingContract: Hex, agreementId: Hex, documentHash: Hex) {
  return wallet.signTypedData({
    account: wallet.account!,
    domain: { name: "ThirdEye StandAgreement", version: "1", chainId: await publicClient.getChainId(), verifyingContract },
    types: { SignAgreement: [{ name: "agreementId", type: "bytes32" }, { name: "documentHash", type: "bytes32" }] },
    primaryType: "SignAgreement",
    message: { agreementId, documentHash },
  });
}

const deploy = () => viem.deployContract("BookingFactory");

async function created(mongoId = "6650f0c2a1b2c3d4e5f60718") {
  const factory = await deploy();
  const id = idOf(mongoId);
  const doc = pdfHash("contrat de location du stand");
  await factory.write.create([id, doc, brand.account.address, hypermarket.account.address]);
  const agreement = await viem.getContractAt("StandAgreement", await factory.read.predictAddress([id]));
  return { factory, agreement, id, doc };
}

describe("BookingFactory", () => {
  it("deploys with the app as owner and its own implementation", async () => {
    const factory = await deploy();
    assert.equal((await factory.read.owner()).toLowerCase(), app.account.address.toLowerCase());
    assert.notEqual(await factory.read.implementation(), zeroAddress);
  });

  it("predicts each rental's address before it exists, the same way the app does", async () => {
    const factory = await deploy();
    const implementation = await factory.read.implementation();
    const a = idOf("a");
    const b = idOf("b");
    const predicted = await factory.read.predictAddress([a]);
    assert.equal(predicted.toLowerCase(), predict(factory.address, implementation, a).toLowerCase());
    assert.notEqual(predicted, await factory.read.predictAddress([b])); // one address per rental

    await viem.assertions.emitWithArgs(
      factory.write.create([a, pdfHash("pdf"), brand.account.address, hypermarket.account.address]),
      factory,
      "AgreementCreated",
      [a, predicted],
    );
    assert.ok(((await publicClient.getCode({ address: predicted })) ?? "0x").length > 2);
  });

  it("only lets the app create, once per rental, with two distinct parties and a document", async () => {
    const factory = await deploy();
    const id = idOf("c");
    const doc = pdfHash("pdf");
    const asStranger = await viem.getContractAt("BookingFactory", factory.address, { client: { wallet: stranger } });
    await viem.assertions.revertWithCustomError(asStranger.write.create([id, doc, brand.account.address, hypermarket.account.address]), factory, "OwnableUnauthorizedAccount");

    const impl = await viem.getContractAt("StandAgreement", await factory.read.implementation());
    await viem.assertions.revertWithCustomError(factory.write.create([id, zeroHash, brand.account.address, hypermarket.account.address]), impl, "EmptyDocumentHash");
    await viem.assertions.revertWithCustomError(factory.write.create([id, doc, brand.account.address, brand.account.address]), impl, "InvalidParties");
    await viem.assertions.revertWithCustomError(factory.write.create([id, doc, zeroAddress, hypermarket.account.address]), impl, "InvalidParties");

    await factory.write.create([id, doc, brand.account.address, hypermarket.account.address]);
    await viem.assertions.revertWithCustomError(factory.write.create([id, doc, brand.account.address, hypermarket.account.address]), factory, "AlreadyCreated");
  });
});

describe("StandAgreement", () => {
  it("holds its document and parties, and can't be initialized again", async () => {
    const { agreement, id, doc } = await created();
    const a = await agreement.read.getAgreement();
    assert.equal(a.documentHash, doc);
    assert.equal(a.brand.toLowerCase(), brand.account.address.toLowerCase());
    assert.equal(a.brandSignedAt, 0n);
    assert.equal(await agreement.read.agreementId(), id);
    await viem.assertions.revertWithCustomError(agreement.write.initialize([id, doc, stranger.account.address, hypermarket.account.address]), agreement, "InvalidInitialization");
  });

  it("can't be used through the implementation itself", async () => {
    const factory = await deploy();
    const impl = await viem.getContractAt("StandAgreement", await factory.read.implementation());
    await viem.assertions.revertWithCustomError(impl.write.initialize([idOf("x"), pdfHash("pdf"), brand.account.address, hypermarket.account.address]), impl, "InvalidInitialization");
  });

  it("is complete and verifiable once both parties signed, the app relaying their signatures", async () => {
    const { agreement, id, doc } = await created();
    const brandSig = await signAgreement(brand, agreement.address, id, doc);
    const hmSig = await signAgreement(hypermarket, agreement.address, id, doc);

    await viem.assertions.emitWithArgs(agreement.write.sign([brandSig]), agreement, "AgreementSigned", [id, brand.account.address]);
    assert.equal(await agreement.read.isFullySigned(), false);

    await viem.assertions.emit(agreement.write.sign([hmSig]), agreement, "AgreementCompleted");
    assert.equal(await agreement.read.isFullySigned(), true);
    assert.equal(await agreement.read.verify([doc]), true);
    assert.equal(await agreement.read.verify([pdfHash("contrat modifié")]), false); // a changed PDF no longer matches
  });

  it("refuses a signature from someone else, for another document, twice, or made for another rental", async () => {
    const { agreement, id, doc } = await created();
    await viem.assertions.revertWithCustomError(agreement.write.sign([await signAgreement(stranger, agreement.address, id, doc)]), agreement, "NotAParty");
    // Signed for another document: recovers to a different address, so not a party.
    await viem.assertions.revertWithCustomError(agreement.write.sign([await signAgreement(brand, agreement.address, id, pdfHash("autre"))]), agreement, "NotAParty");

    const brandSig = await signAgreement(brand, agreement.address, id, doc);
    await agreement.write.sign([brandSig]);
    await viem.assertions.revertWithCustomError(agreement.write.sign([brandSig]), agreement, "AlreadySigned");

    // The same parties and document on another rental: a signature made for the first contract doesn't count there.
    const other = await created("6650f0c2a1b2c3d4e5f60719");
    await viem.assertions.revertWithCustomError(other.agreement.write.sign([brandSig]), other.agreement, "NotAParty");
  });
});
