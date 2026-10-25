// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {ECDSA} from "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";
import {EIP712} from "@openzeppelin/contracts/utils/cryptography/EIP712.sol";

/// @title Stand booking contracts between a brand and a hypermarket (ThirdEye, Campaigns module).
/// @notice Only a fingerprint goes on chain: the SHA-256 of the contract PDF, never its text or any personal data.
/// The app (owner) registers a contract; each party signs it off chain with its wallet (EIP-712, no gas), and anyone
/// (the app, as a relayer paying the gas) submits the signatures. Once both have signed, the agreement is final:
/// there is no function to change or delete it.
contract BookingContract is EIP712, Ownable {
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

    mapping(bytes32 agreementId => Agreement) private _agreements;

    event AgreementRegistered(bytes32 indexed agreementId, bytes32 documentHash, address indexed brand, address indexed hypermarket);
    event AgreementSigned(bytes32 indexed agreementId, address indexed signer);
    event AgreementCompleted(bytes32 indexed agreementId);

    error AlreadyRegistered(bytes32 agreementId);
    error NotRegistered(bytes32 agreementId);
    error InvalidParties();
    error EmptyDocumentHash();
    error NotAParty(address signer);
    error AlreadySigned(address signer);

    constructor() EIP712("ThirdEye BookingContract", "1") Ownable(msg.sender) {}

    /// @notice Registers a contract to be signed. Only the app can, and only once per id.
    function register(bytes32 agreementId, bytes32 documentHash, address brand, address hypermarket) external onlyOwner {
        if (_agreements[agreementId].registeredAt != 0) revert AlreadyRegistered(agreementId);
        if (documentHash == bytes32(0)) revert EmptyDocumentHash();
        if (brand == address(0) || hypermarket == address(0) || brand == hypermarket) revert InvalidParties();
        _agreements[agreementId] = Agreement(documentHash, brand, hypermarket, uint64(block.timestamp), 0, 0);
        emit AgreementRegistered(agreementId, documentHash, brand, hypermarket);
    }

    /// @notice Records a party's EIP-712 signature. Anyone may submit it: the signature itself proves who signed.
    function sign(bytes32 agreementId, bytes calldata signature) external {
        Agreement storage a = _agreements[agreementId];
        if (a.registeredAt == 0) revert NotRegistered(agreementId);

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

    function getAgreement(bytes32 agreementId) external view returns (Agreement memory) {
        return _agreements[agreementId];
    }

    function isFullySigned(bytes32 agreementId) public view returns (bool) {
        Agreement storage a = _agreements[agreementId];
        return a.brandSignedAt != 0 && a.hypermarketSignedAt != 0;
    }

    /// @notice True when both parties signed exactly this document: recompute the PDF's SHA-256 and pass it here.
    function verify(bytes32 agreementId, bytes32 documentHash) external view returns (bool) {
        return isFullySigned(agreementId) && _agreements[agreementId].documentHash == documentHash;
    }

    /// @notice The EIP-712 domain separator, for wallets and the app to build the signed message.
    function domainSeparator() external view returns (bytes32) {
        return _domainSeparatorV4();
    }
}
