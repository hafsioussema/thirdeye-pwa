// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {ECDSA} from "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";
import {EIP712} from "@openzeppelin/contracts/utils/cryptography/EIP712.sol";
import {Initializable} from "@openzeppelin/contracts/proxy/utils/Initializable.sol";

/// @title The rental contract of one stand, between a brand and a hypermarket (ThirdEye, Campaigns module).
/// @notice One StandAgreement per stand rental, each at its own address: BookingFactory creates it as a minimal clone
/// (EIP-1167) of one implementation. Only a fingerprint goes on chain: the SHA-256 of the contract PDF, never its text
/// or any personal data. Each party signs off chain with its wallet (EIP-712, no gas) and anyone (the app, as a relayer
/// paying the gas) submits the signatures. Once both have signed, the agreement is final: nothing can change it.
/// @dev The EIP-712 domain's verifyingContract is this clone's own address, so a signature counts here only.
contract StandAgreement is EIP712, Initializable {
    struct Agreement {
        bytes32 documentHash;
        address brand;
        address hypermarket;
        uint64 registeredAt;
        uint64 brandSignedAt;
        uint64 hypermarketSignedAt;
    }

    /// @dev What each party signs: this agreement, for exactly this document.
    bytes32 public constant SIGN_TYPEHASH = keccak256("SignAgreement(bytes32 agreementId,bytes32 documentHash)");

    /// @notice The app's key for this rental (also the CREATE2 salt of this clone).
    bytes32 public agreementId;
    Agreement private _agreement;

    event AgreementRegistered(bytes32 indexed agreementId, bytes32 documentHash, address indexed brand, address indexed hypermarket);
    event AgreementSigned(bytes32 indexed agreementId, address indexed signer);
    event AgreementCompleted(bytes32 indexed agreementId);

    error InvalidParties();
    error EmptyDocumentHash();
    error NotAParty(address signer);
    error AlreadySigned(address signer);

    /// @dev The implementation itself can never be initialized: only its clones are.
    constructor() EIP712("ThirdEye StandAgreement", "1") {
        _disableInitializers();
    }

    /// @notice Sets the document and the two parties, once. BookingFactory calls it in the transaction that creates
    /// the clone, so nobody else can initialize it first.
    function initialize(bytes32 id, bytes32 documentHash, address brand, address hypermarket) external initializer {
        if (documentHash == bytes32(0)) revert EmptyDocumentHash();
        if (brand == address(0) || hypermarket == address(0) || brand == hypermarket) revert InvalidParties();
        agreementId = id;
        _agreement = Agreement(documentHash, brand, hypermarket, uint64(block.timestamp), 0, 0);
        emit AgreementRegistered(id, documentHash, brand, hypermarket);
    }

    /// @notice Records a party's EIP-712 signature. Anyone may submit it: the signature itself proves who signed.
    function sign(bytes calldata signature) external {
        Agreement storage a = _agreement;
        bytes32 digest = _hashTypedDataV4(keccak256(abi.encode(SIGN_TYPEHASH, agreementId, a.documentHash)));
        address signer = ECDSA.recover(digest, signature);

        if (signer == a.brand) {
            if (a.brandSignedAt != 0) revert AlreadySigned(signer);
            a.brandSignedAt = uint64(block.timestamp);
        } else if (signer == a.hypermarket) {
            if (a.hypermarketSignedAt != 0) revert AlreadySigned(signer);
            a.hypermarketSignedAt = uint64(block.timestamp);
        } else {
            revert NotAParty(signer);
        }

        emit AgreementSigned(agreementId, signer);
        if (a.brandSignedAt != 0 && a.hypermarketSignedAt != 0) emit AgreementCompleted(agreementId);
    }

    function getAgreement() external view returns (Agreement memory) {
        return _agreement;
    }

    function isFullySigned() public view returns (bool) {
        return _agreement.brandSignedAt != 0 && _agreement.hypermarketSignedAt != 0;
    }

    /// @notice True when both parties signed exactly this document: recompute the PDF's SHA-256 and pass it here.
    function verify(bytes32 documentHash) external view returns (bool) {
        return isFullySigned() && _agreement.documentHash == documentHash;
    }

    /// @notice The EIP-712 domain separator, for wallets and the app to build the signed message.
    function domainSeparator() external view returns (bytes32) {
        return _domainSeparatorV4();
    }
}
