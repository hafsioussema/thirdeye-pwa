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

/** The deposit every hypermarket pays per rental (0.001 ETH). */
const DEPOSIT = 1_000_000_000_000_000n;
const DAY = 86_400n;
/** A fixed far-future period (2096) for the tests that don't depend on time. */
const START = 4_000_000_000n;
const END = START + 5n * DAY;

const deploy = () => viem.deployContract("BookingFactory", [DEPOSIT]);

/** A rental period: its first day starts `inDays` from now, for `days` days. */
async function period(inDays = 10n, days = 5n) {
  const now = (await publicClient.getBlock()).timestamp;
  const startsAt = now + inDays * DAY;
  return { startsAt, endsAt: startsAt + days * DAY };
}

async function created(mongoId = "6650f0c2a1b2c3d4e5f60718", when = { startsAt: START, endsAt: END }) {
  const factory = await deploy();
  const id = idOf(mongoId);
  const doc = pdfHash("contrat de location du stand");
  await factory.write.create([id, doc, brand.account.address, hypermarket.account.address, when.startsAt, when.endsAt]);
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
      factory.write.create([a, pdfHash("pdf"), brand.account.address, hypermarket.account.address, START, END]),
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
    await viem.assertions.revertWithCustomError(asStranger.write.create([id, doc, brand.account.address, hypermarket.account.address, START, END]), factory, "OwnableUnauthorizedAccount");

    const impl = await viem.getContractAt("StandAgreement", await factory.read.implementation());
    await viem.assertions.revertWithCustomError(factory.write.create([id, zeroHash, brand.account.address, hypermarket.account.address, START, END]), impl, "EmptyDocumentHash");
    await viem.assertions.revertWithCustomError(factory.write.create([id, doc, brand.account.address, brand.account.address, START, END]), impl, "InvalidParties");
    await viem.assertions.revertWithCustomError(factory.write.create([id, doc, zeroAddress, hypermarket.account.address, START, END]), impl, "InvalidParties");

    await factory.write.create([id, doc, brand.account.address, hypermarket.account.address, START, END]);
    await viem.assertions.revertWithCustomError(factory.write.create([id, doc, brand.account.address, hypermarket.account.address, START, END]), factory, "AlreadyCreated");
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
    await viem.assertions.revertWithCustomError(agreement.write.initialize([id, doc, stranger.account.address, hypermarket.account.address, START, END, DEPOSIT, zeroAddress]), agreement, "InvalidInitialization");
  });

  it("can't be used through the implementation itself", async () => {
    const factory = await deploy();
    const impl = await viem.getContractAt("StandAgreement", await factory.read.implementation());
    await viem.assertions.revertWithCustomError(impl.write.initialize([idOf("x"), pdfHash("pdf"), brand.account.address, hypermarket.account.address, START, END, DEPOSIT, zeroAddress]), impl, "InvalidInitialization");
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

/* ---------- deposit, withdrawal and collection card ---------- */

const testClient = await viem.getTestClient();
/** Moves the chain's clock forward. */
async function wait(seconds: bigint) {
  await testClient.increaseTime({ seconds: Number(seconds) });
  await testClient.mine({ blocks: 1 });
}

/** A rental signed by both parties, its deposit paid or not, the hypermarket acting from its own wallet. */
async function signedRental(when: { startsAt: bigint; endsAt: bigint }, { deposit = true } = {}) {
  const r = await created("6650f0c2a1b2c3d4e5f60720", when);
  await r.agreement.write.sign([await signAgreement(brand, r.agreement.address, r.id, r.doc)]);
  await r.agreement.write.sign([await signAgreement(hypermarket, r.agreement.address, r.id, r.doc)]);
  const asHypermarket = await viem.getContractAt("StandAgreement", r.agreement.address, { client: { wallet: hypermarket } });
  if (deposit) await asHypermarket.write.payDeposit({ value: DEPOSIT });
  const card = await viem.getContractAt("RentalCard", await r.factory.read.card());
  return { ...r, asHypermarket, card };
}

/** The card's metadata, decoded from its data: URI. */
async function metadataOf(card: Awaited<ReturnType<typeof signedRental>>["card"], id: Hex) {
  const uri = await card.read.tokenURI([BigInt(id)]);
  assert.ok(uri.startsWith("data:application/json;base64,"));
  return JSON.parse(Buffer.from(uri.slice("data:application/json;base64,".length), "base64").toString("utf8")) as {
    name: string;
    image: string;
    attributes: { trait_type: string; value: string }[];
  };
}
const statusOf = (m: Awaited<ReturnType<typeof metadataOf>>) => m.attributes.find((a) => a.trait_type === "Statut")?.value;

describe("Deposit and collection card", () => {
  it("is pending until the hypermarket pays the deposit, then mints the brand's card", async () => {
    const r = await signedRental(await period(), { deposit: false });
    assert.equal(await r.agreement.read.isFullySigned(), true);
    assert.equal(await r.agreement.read.status(), 0); // Pending: no deposit yet
    assert.equal(await r.agreement.read.completed(), false);

    await viem.assertions.revertWithCustomError(r.asHypermarket.write.payDeposit({ value: DEPOSIT - 1n }), r.agreement, "WrongDeposit");
    const asBrand = await viem.getContractAt("StandAgreement", r.agreement.address, { client: { wallet: brand } });
    await viem.assertions.revertWithCustomError(asBrand.write.payDeposit({ value: DEPOSIT }), r.agreement, "NotHypermarket");

    await viem.assertions.emit(r.asHypermarket.write.payDeposit({ value: DEPOSIT }), r.agreement, "DepositPaid");
    assert.equal(await r.agreement.read.status(), 1); // Active
    assert.equal(await publicClient.getBalance({ address: r.agreement.address }), DEPOSIT);
    assert.equal((await r.card.read.ownerOf([BigInt(r.id)])).toLowerCase(), brand.account.address.toLowerCase());
    await viem.assertions.revertWithCustomError(r.asHypermarket.write.payDeposit({ value: DEPOSIT }), r.agreement, "DepositAlreadyPaid");
  });

  it("draws the card on chain, and the card follows the rental", async () => {
    const r = await signedRental(await period());
    const m = await metadataOf(r.card, r.id);
    assert.ok(m.name.startsWith("Location de stand #"));
    assert.ok(m.image.startsWith("data:image/svg+xml;base64,"));
    assert.ok(Buffer.from(m.image.split(",")[1], "base64").toString("utf8").includes("<svg"));
    assert.equal(statusOf(m), "Active");

    await r.asHypermarket.write.withdraw();
    assert.equal(statusOf(await metadataOf(r.card, r.id)), "Annulée");
  });

  it("only lets a rental of the factory mint a card", async () => {
    const r = await signedRental(await period());
    await viem.assertions.revertWithCustomError(r.card.write.mint([stranger.account.address, 1n]), r.card, "NotAnAgreement");
  });

  it("refunds the deposit when the hypermarket withdraws early enough", async () => {
    const r = await signedRental(await period(10n));
    await viem.assertions.emitWithArgs(r.asHypermarket.write.withdraw(), r.agreement, "Withdrawn", [r.id, false, hypermarket.account.address, DEPOSIT]);
    assert.equal(await r.agreement.read.depositState(), 2); // Refunded
    assert.equal(await r.agreement.read.status(), 3); // Cancelled
    assert.equal(await publicClient.getBalance({ address: r.agreement.address }), 0n);
    await viem.assertions.revertWithCustomError(r.asHypermarket.write.withdraw(), r.agreement, "AlreadyCancelled");
  });

  it("gives the deposit to the brand when the hypermarket withdraws at the last minute", async () => {
    const r = await signedRental(await period(1n)); // first day tomorrow: less than 48 hours away
    const before = await publicClient.getBalance({ address: brand.account.address });
    await viem.assertions.emitWithArgs(r.asHypermarket.write.withdraw(), r.agreement, "Withdrawn", [r.id, true, brand.account.address, DEPOSIT]);
    assert.equal(await r.agreement.read.depositState(), 3); // Forfeited
    assert.equal(await publicClient.getBalance({ address: brand.account.address }), before + DEPOSIT);
  });

  it("only lets the hypermarket withdraw, and not once the rental is over", async () => {
    const r = await signedRental(await period(3n, 2n));
    const asBrand = await viem.getContractAt("StandAgreement", r.agreement.address, { client: { wallet: brand } });
    await viem.assertions.revertWithCustomError(asBrand.write.withdraw(), r.agreement, "NotHypermarket");
    await wait(6n * DAY);
    await viem.assertions.revertWithCustomError(r.asHypermarket.write.withdraw(), r.agreement, "RentalOver");
  });

  it("gives the deposit back to the hypermarket once the rental ended, whoever asks", async () => {
    const r = await signedRental(await period(3n, 2n));
    await viem.assertions.revertWithCustomError(r.agreement.write.releaseDeposit(), r.agreement, "RentalNotOver");
    await wait(6n * DAY);
    assert.equal(await r.agreement.read.status(), 2); // Ended
    assert.equal(statusOf(await metadataOf(r.card, r.id)), "Terminée");

    const before = await publicClient.getBalance({ address: hypermarket.account.address });
    await viem.assertions.emit(r.agreement.write.releaseDeposit(), r.agreement, "DepositReleased"); // sent by the app
    assert.equal(await r.agreement.read.depositState(), 4); // Released
    assert.equal(await publicClient.getBalance({ address: hypermarket.account.address }), before + DEPOSIT);
    await viem.assertions.revertWithCustomError(r.agreement.write.releaseDeposit(), r.agreement, "NoDepositHeld");
  });

  it("refuses a period that ends before it starts", async () => {
    const factory = await deploy();
    const impl = await viem.getContractAt("StandAgreement", await factory.read.implementation());
    await viem.assertions.revertWithCustomError(
      factory.write.create([idOf("p"), pdfHash("pdf"), brand.account.address, hypermarket.account.address, END, START]),
      impl,
      "InvalidPeriod",
    );
  });
});
