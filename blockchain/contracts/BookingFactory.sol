// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {Clones} from "@openzeppelin/contracts/proxy/Clones.sol";
import {StandAgreement} from "./StandAgreement.sol";

/// @title Creates one StandAgreement per stand rental (ThirdEye, Campaigns module).
/// @notice Deployed once per chain; its address is the only one the app is configured with. Each rental gets its own
/// contract: a minimal clone (EIP-1167) of one StandAgreement implementation, at a CREATE2 address derived from the
/// rental's agreementId. That address is known before the clone exists, so the parties can sign it in advance.
contract BookingFactory is Ownable {
    /// @notice The StandAgreement every clone delegates to, deployed with this factory.
    address public immutable implementation;

    event AgreementCreated(bytes32 indexed agreementId, address indexed agreement);

    error AlreadyCreated(bytes32 agreementId, address agreement);

    constructor() Ownable(msg.sender) {
        implementation = address(new StandAgreement());
    }

    /// @notice Creates and initializes the rental's contract, at predictAddress(agreementId). Only the app, once per id.
    function create(bytes32 agreementId, bytes32 documentHash, address brand, address hypermarket) external onlyOwner returns (address agreement) {
        address predicted = predictAddress(agreementId);
        if (predicted.code.length != 0) revert AlreadyCreated(agreementId, predicted);
        agreement = Clones.cloneDeterministic(implementation, agreementId);
        StandAgreement(agreement).initialize(agreementId, documentHash, brand, hypermarket);
        emit AgreementCreated(agreementId, agreement);
    }

    /// @notice Where the rental's contract is (or will be) deployed.
    function predictAddress(bytes32 agreementId) public view returns (address) {
        return Clones.predictDeterministicAddress(implementation, agreementId);
    }
}
