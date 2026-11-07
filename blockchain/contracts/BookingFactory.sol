// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {Clones} from "@openzeppelin/contracts/proxy/Clones.sol";
import {RentalCard} from "./RentalCard.sol";
import {StandAgreement} from "./StandAgreement.sol";

/// @title Creates one StandAgreement per stand rental (ThirdEye, Campaigns module).
/// @notice Deployed once per chain; its address is the only one the app is configured with. Each rental gets its own
/// contract: a minimal clone (EIP-1167) of one StandAgreement implementation, at a CREATE2 address derived from the
/// rental's agreementId. That address is known before the clone exists, so the parties can sign it in advance.
/// The factory also deploys the RentalCard collection (one NFT per completed rental, for the brand) and fixes the
/// deposit every hypermarket pays to guarantee a rental.
contract BookingFactory is Ownable {
    /// @notice The StandAgreement every clone delegates to, deployed with this factory.
    address public immutable implementation;
    /// @notice The collection of rental cards, deployed with this factory.
    RentalCard public immutable card;
    /// @notice The deposit of each rental, in the chain's native unit (wei; tinybar on Hedera).
    uint256 public immutable depositAmount;
    /// @notice The rentals this factory created: only they may mint their card.
    mapping(address agreement => bool) public isAgreement;

    event AgreementCreated(bytes32 indexed agreementId, address indexed agreement);

    error AlreadyCreated(bytes32 agreementId, address agreement);

    constructor(uint256 depositAmount_) Ownable(msg.sender) {
        implementation = address(new StandAgreement());
        card = new RentalCard(address(this));
        depositAmount = depositAmount_;
    }

    /// @notice Creates and initializes the rental's contract, at predictAddress(agreementId). Only the app, once per id.
    /// `startsAt` and `endsAt` are the start of its first day and the end of its last day (UTC seconds).
    function create(
        bytes32 agreementId,
        bytes32 documentHash,
        address brand,
        address hypermarket,
        uint64 startsAt,
        uint64 endsAt
    ) external onlyOwner returns (address agreement) {
        address predicted = predictAddress(agreementId);
        if (predicted.code.length != 0) revert AlreadyCreated(agreementId, predicted);
        agreement = Clones.cloneDeterministic(implementation, agreementId);
        isAgreement[agreement] = true;
        StandAgreement(agreement).initialize(agreementId, documentHash, brand, hypermarket, startsAt, endsAt, depositAmount, address(card));
        emit AgreementCreated(agreementId, agreement);
    }

    /// @notice Where the rental's contract is (or will be) deployed.
    function predictAddress(bytes32 agreementId) public view returns (address) {
        return Clones.predictDeterministicAddress(implementation, agreementId);
    }
}
