// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

/// @notice The part of the provenance registry that this contract asks.
interface IAccessRegistry {
    function platform() external view returns (address);
    function isApproved(bytes32 requestId) external view returns (bool);
}

/// @title Owners' decisions about models that researchers designed themselves
/// @notice A model appears only as the SHA-256 fingerprint of its package. The package holds a
///         random value, so nobody can test a guessed design against the fingerprint.
/// @dev Separate from ProvenanceRegistry, which therefore keeps its address and its history.
contract ModelApprovals {
    enum ModelDecision {
        None,
        Approved,
        Rejected
    }

    /// @notice Holds the access decisions, without which no model is approved.
    IAccessRegistry public immutable registry;

    /// @notice The only account allowed to record a decision: the one that owns the registry.
    address public immutable platform;

    mapping(bytes32 requestId => mapping(bytes32 modelRef => ModelDecision)) private _decisions;

    event ModelDecided(
        bytes32 indexed requestId,
        bytes32 indexed modelRef,
        ModelDecision decision
    );

    error NotPlatform();
    error AccessNotApproved(bytes32 requestId);
    error InvalidValue();

    constructor(IAccessRegistry registry_) {
        registry = registry_;
        platform = registry_.platform();
    }

    /// @param modelRef SHA-256 of the model package.
    function recordModelDecision(
        bytes32 requestId,
        bytes32 modelRef,
        ModelDecision decision
    ) external {
        if (msg.sender != platform) revert NotPlatform();
        if (requestId == 0 || modelRef == 0 || decision == ModelDecision.None) {
            revert InvalidValue();
        }
        if (decision == ModelDecision.Approved && !registry.isApproved(requestId)) {
            revert AccessNotApproved(requestId);
        }
        _decisions[requestId][modelRef] = decision;
        emit ModelDecided(requestId, modelRef, decision);
    }

    /// @notice True only while the owner's access decision and model decision are both in force.
    ///         An expired, revoked or closed access therefore ends every model approval too.
    function isModelApproved(bytes32 requestId, bytes32 modelRef) external view returns (bool) {
        return
            _decisions[requestId][modelRef] == ModelDecision.Approved &&
            registry.isApproved(requestId);
    }
}
