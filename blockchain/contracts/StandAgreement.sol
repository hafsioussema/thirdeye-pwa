// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Address} from "@openzeppelin/contracts/utils/Address.sol";
import {ECDSA} from "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";
import {EIP712} from "@openzeppelin/contracts/utils/cryptography/EIP712.sol";
import {Initializable} from "@openzeppelin/contracts/proxy/utils/Initializable.sol";

/// @dev The rental's collection card (RentalCard.sol).
interface IRentalCardMinter {
    function mint(address to, uint256 tokenId) external;
}

/// @title The rental contract of one stand, between a brand and a hypermarket (ThirdEye, Campaigns module).
/// @notice One StandAgreement per stand rental, each at its own address: BookingFactory creates it as a minimal clone
/// (EIP-1167) of one implementation. Only a fingerprint goes on chain: the SHA-256 of the contract PDF, never its text
/// or any personal data. Each party signs off chain with its wallet (EIP-712, no gas) and anyone (the app, as a relayer
/// paying the gas) submits the signatures. Once both have signed, the document is final: nothing can change it.
///
/// The hypermarket also guarantees the rental with a deposit (a fixed amount, set by the factory), paid from its own
/// wallet. Once both signatures and the deposit are in, the rental is complete and the brand receives its collection
/// card (RentalCard). The hypermarket may withdraw before the rental ends: its deposit is refunded, unless it withdraws
/// at the last minute (less than LAST_MINUTE before the first day) from a signed rental, when it goes to the brand.
/// A rental that ends normally gives the deposit back to the hypermarket (releaseDeposit, callable by anyone).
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

    /// @notice Pending: signatures or deposit missing. Active: complete, not over. Ended: complete and over.
    /// Cancelled: the hypermarket withdrew.
    enum Status {
        Pending,
        Active,
        Ended,
        Cancelled
    }

    /// @notice Where the deposit is: never paid, held here, refunded or released to the hypermarket, or forfeited to
    /// the brand.
    enum DepositState {
        None,
        Held,
        Refunded,
        Forfeited,
        Released
    }

    /// @dev What each party signs: this agreement, for exactly this document.
    bytes32 public constant SIGN_TYPEHASH = keccak256("SignAgreement(bytes32 agreementId,bytes32 documentHash)");
    /// @notice A withdrawal this close to the first day (or later) costs the hypermarket its deposit.
    uint64 public constant LAST_MINUTE = 48 hours;

    /// @notice The app's key for this rental (also the CREATE2 salt of this clone, and its card's token id).
    bytes32 public agreementId;
    Agreement private _agreement;

    /// @notice The rental period: from the start of its first day to the end of its last day (UTC seconds).
    uint64 public startsAt;
    uint64 public endsAt;
    /// @notice The deposit the hypermarket pays, in the chain's native unit (wei; tinybar on Hedera). 0: none asked.
    uint256 public depositAmount;
    DepositState public depositState;
    uint64 public depositPaidAt;
    /// @notice Set when the hypermarket withdrew.
    uint64 public cancelledAt;
    /// @notice Both signatures and the deposit are in: the brand's card is minted.
    bool public completed;
    /// @notice The collection the rental's card is minted in.
    address public card;

    event AgreementRegistered(bytes32 indexed agreementId, bytes32 documentHash, address indexed brand, address indexed hypermarket);
    event AgreementSigned(bytes32 indexed agreementId, address indexed signer);
    event AgreementCompleted(bytes32 indexed agreementId);
    event DepositPaid(bytes32 indexed agreementId, address indexed from, uint256 amount);
    event Withdrawn(bytes32 indexed agreementId, bool forfeited, address indexed depositTo, uint256 amount);
    event DepositReleased(bytes32 indexed agreementId, address indexed to, uint256 amount);

    error InvalidParties();
    error EmptyDocumentHash();
    error InvalidPeriod();
    error NotAParty(address signer);
    error AlreadySigned(address signer);
    error NotHypermarket(address caller);
    error WrongDeposit(uint256 expected, uint256 sent);
    error DepositAlreadyPaid();
    error NoDepositHeld();
    error AlreadyCancelled();
    error RentalOver();
    error RentalNotOver();

    /// @dev The implementation itself can never be initialized: only its clones are.
    constructor() EIP712("ThirdEye StandAgreement", "1") {
        _disableInitializers();
    }

    /// @notice Sets the document, the two parties, the period and the deposit, once. BookingFactory calls it in the
    /// transaction that creates the clone, so nobody else can initialize it first.
    function initialize(
        bytes32 id,
        bytes32 documentHash,
        address brand,
        address hypermarket,
        uint64 startsAt_,
        uint64 endsAt_,
        uint256 depositAmount_,
        address card_
    ) external initializer {
        if (documentHash == bytes32(0)) revert EmptyDocumentHash();
        if (brand == address(0) || hypermarket == address(0) || brand == hypermarket) revert InvalidParties();
        if (startsAt_ >= endsAt_) revert InvalidPeriod();
        agreementId = id;
        _agreement = Agreement(documentHash, brand, hypermarket, uint64(block.timestamp), 0, 0);
        startsAt = startsAt_;
        endsAt = endsAt_;
        depositAmount = depositAmount_;
        card = card_;
        emit AgreementRegistered(id, documentHash, brand, hypermarket);
    }

    /// @notice Records a party's EIP-712 signature. Anyone may submit it: the signature itself proves who signed.
    function sign(bytes calldata signature) external {
        if (cancelledAt != 0) revert AlreadyCancelled();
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
        _complete();
    }

    /// @notice The hypermarket pays its deposit, from its own wallet, exactly depositAmount.
    function payDeposit() external payable {
        if (msg.sender != _agreement.hypermarket) revert NotHypermarket(msg.sender);
        if (cancelledAt != 0) revert AlreadyCancelled();
        if (block.timestamp >= endsAt) revert RentalOver();
        if (depositState != DepositState.None) revert DepositAlreadyPaid();
        if (depositAmount == 0 || msg.value != depositAmount) revert WrongDeposit(depositAmount, msg.value);
        depositState = DepositState.Held;
        depositPaidAt = uint64(block.timestamp);
        emit DepositPaid(agreementId, msg.sender, msg.value);
        _complete();
    }

    /// @notice The hypermarket withdraws from the rental, before it ends. Its deposit, if paid, is refunded; or goes to
    /// the brand when both had signed and the first day is less than LAST_MINUTE away (or already started).
    function withdraw() external {
        Agreement storage a = _agreement;
        if (msg.sender != a.hypermarket) revert NotHypermarket(msg.sender);
        if (cancelledAt != 0) revert AlreadyCancelled();
        if (block.timestamp >= endsAt) revert RentalOver();
        cancelledAt = uint64(block.timestamp);

        uint256 amount = depositState == DepositState.Held ? depositAmount : 0;
        bool forfeited = amount > 0 && isFullySigned() && block.timestamp + LAST_MINUTE > startsAt;
        address to = forfeited ? a.brand : a.hypermarket;
        if (amount > 0) depositState = forfeited ? DepositState.Forfeited : DepositState.Refunded;
        emit Withdrawn(agreementId, forfeited, to, amount);
        if (amount > 0) Address.sendValue(payable(to), amount); // state first, then the transfer
    }

    /// @notice Once the rental is over without a withdrawal, gives the deposit back to the hypermarket. Anyone may call
    /// it (the app does, paying the gas): the money can only go to the hypermarket.
    function releaseDeposit() external {
        if (cancelledAt != 0) revert AlreadyCancelled();
        if (block.timestamp < endsAt) revert RentalNotOver();
        if (depositState != DepositState.Held) revert NoDepositHeld();
        depositState = DepositState.Released;
        address to = _agreement.hypermarket;
        emit DepositReleased(agreementId, to, depositAmount);
        Address.sendValue(payable(to), depositAmount);
    }

    /// @dev Both signatures and the deposit (when one is asked) are in: mint the brand's card, once.
    function _complete() private {
        if (completed || !isFullySigned()) return;
        if (depositAmount != 0 && depositState != DepositState.Held) return;
        completed = true;
        if (card != address(0)) IRentalCardMinter(card).mint(_agreement.brand, uint256(agreementId));
    }

    function status() external view returns (Status) {
        if (cancelledAt != 0) return Status.Cancelled;
        if (!completed) return Status.Pending;
        if (block.timestamp >= endsAt) return Status.Ended;
        return Status.Active;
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
