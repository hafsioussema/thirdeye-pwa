import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { network } from "hardhat";
import { keccak256, sha256, toHex, zeroAddress, zeroHash, type Hex, type WalletClient } from "viem";

const { viem } = await network.create();
const publicClient = await viem.getPublicClient();
const [app, brand, hypermarket, stranger] = await viem.getWalletClients();

/** The app's contract id becomes a bytes32 key; the PDF becomes its SHA-256. */
const idOf = (mongoId: string) => keccak256(toHex(mongoId));
const pdfHash = (text: string) => sha256(toHex(text));

async function deploy() {
  return viem.deployContract("BookingContract");
}

/** What a party's wallet signs (EIP-712): this agreement, for exactly this document. */
async function signAgreement(wallet: WalletClient, verifyingContract: Hex, agreementId: Hex, documentHash: Hex) {
  return wallet.signTypedData({
    account: wallet.account!,
    domain: { name: "ThirdEye BookingContract", version: "1", chainId: await publicClient.getChainId(), verifyingContract },
    types: { SignAgreement: [{ name: "agreementId", type: "bytes32" }, { name: "documentHash", type: "bytes32" }] },
    primaryType: "SignAgreement",
    message: { agreementId, documentHash },
  });
}

async function registered() {
  const contract = await deploy();
  const id = idOf("6650f0c2a1b2c3d4e5f60718");
  const doc = pdfHash("contrat de location du stand");
  await contract.write.register([id, doc, brand.account.address, hypermarket.account.address]);
  return { contract, id, doc };
}

describe("BookingContract", () => {
  it("registers a contract and emits its parties", async () => {
    const contract = await deploy();
    const id = idOf("a");
    const doc = pdfHash("pdf");
    await viem.assertions.emitWithArgs(
      contract.write.register([id, doc, brand.account.address, hypermarket.account.address]),
      contract,
      "AgreementRegistered",
      [id, doc, brand.account.address, hypermarket.account.address],
    );
    const a = await contract.read.getAgreement([id]);
    assert.equal(a.documentHash, doc);
    assert.equal(a.brandSignedAt, 0n);
  });

  it("only lets the app register, once, with two distinct parties and a document", async () => {
    const contract = await deploy();
    const id = idOf("b");
    const doc = pdfHash("pdf");
    const asStranger = await viem.getContractAt("BookingContract", contract.address, { client: { wallet: stranger } });
    await viem.assertions.revertWithCustomError(
      asStranger.write.register([id, doc, brand.account.address, hypermarket.account.address]),
      contract,
      "OwnableUnauthorizedAccount",
    );
    await viem.assertions.revertWithCustomError(contract.write.register([id, zeroHash, brand.account.address, hypermarket.account.address]), contract, "EmptyDocumentHash");
    await viem.assertions.revertWithCustomError(contract.write.register([id, doc, brand.account.address, brand.account.address]), contract, "InvalidParties");
    await viem.assertions.revertWithCustomError(contract.write.register([id, doc, zeroAddress, hypermarket.account.address]), contract, "InvalidParties");
    await contract.write.register([id, doc, brand.account.address, hypermarket.account.address]);
    await viem.assertions.revertWithCustomError(contract.write.register([id, doc, brand.account.address, hypermarket.account.address]), contract, "AlreadyRegistered");
  });

  it("is complete and verifiable once both parties signed, the app relaying their signatures", async () => {
    const { contract, id, doc } = await registered();
    const brandSig = await signAgreement(brand, contract.address, id, doc);
    const hmSig = await signAgreement(hypermarket, contract.address, id, doc);

    await viem.assertions.emitWithArgs(contract.write.sign([id, brandSig]), contract, "AgreementSigned", [id, brand.account.address]);
    assert.equal(await contract.read.isFullySigned([id]), false);

    await viem.assertions.emit(contract.write.sign([id, hmSig]), contract, "AgreementCompleted");
    assert.equal(await contract.read.isFullySigned([id]), true);
    assert.equal(await contract.read.verify([id, doc]), true);
    assert.equal(await contract.read.verify([id, pdfHash("contrat modifié")]), false); // a changed PDF no longer matches
  });

  it("refuses a signature from someone else, for another document, twice, or for an unknown contract", async () => {
    const { contract, id, doc } = await registered();
    await viem.assertions.revertWithCustomError(contract.write.sign([id, await signAgreement(stranger, contract.address, id, doc)]), contract, "NotAParty");
    // Signed for another document: recovers to a different address, so not a party.
    await viem.assertions.revertWithCustomError(contract.write.sign([id, await signAgreement(brand, contract.address, id, pdfHash("autre"))]), contract, "NotAParty");

    const brandSig = await signAgreement(brand, contract.address, id, doc);
    await contract.write.sign([id, brandSig]);
    await viem.assertions.revertWithCustomError(contract.write.sign([id, brandSig]), contract, "AlreadySigned");

    const unknown = idOf("inconnu");
    await viem.assertions.revertWithCustomError(contract.write.sign([unknown, brandSig]), contract, "NotRegistered");
  });

  it("deploys with the app as owner", async () => {
    const contract = await deploy();
    assert.equal((await contract.read.owner()).toLowerCase(), app.account.address.toLowerCase());
  });
});
