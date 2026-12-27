// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

/// @title Provenance registry for datasets, access decisions and training jobs
/// @notice Tamper-evident record of hashes, references and events. It never holds raw data,
///         names, email addresses or payments. Owners and researchers appear only as the
///         SHA-256 hash of their platform pseudonym.
contract ProvenanceRegistry {
    enum DatasetStatus {
        None,
        Active,
        Withdrawn
    }

    enum Decision {
        None,
        Approved,
        Rejected,
        Revoked,
        Closed
    }

    enum JobEventType {
        None,
        Started,
        Completed,
        Failed,
        Cancelled
    }

    struct Dataset {
        bytes32 fingerprint;
        bytes32 licenseRef;
        uint32 versionNo;
        DatasetStatus status;
    }

    struct Access {
        bytes32 datasetId;
        uint64 expiresAt;
        Decision decision;
    }

    /// @notice The only account allowed to change state.
    address public immutable platform;

    mapping(bytes32 datasetId => Dataset) private _datasets;
    mapping(bytes32 fingerprint => bytes32 datasetId) private _fingerprintHolder;
    mapping(bytes32 requestId => Access) private _access;

    event DatasetRegistered(
        bytes32 indexed datasetId,
        bytes32 indexed fingerprint,
        bytes32 licenseRef,
        bytes32 indexed ownerRef
    );
    event DatasetVersioned(
        bytes32 indexed datasetId,
        bytes32 indexed fingerprint,
        bytes32 licenseRef,
        uint32 versionNo
    );
    event DatasetStatusChanged(bytes32 indexed datasetId, DatasetStatus status);
    event AccessDecision(
        bytes32 indexed requestId,
        bytes32 indexed datasetId,
        bytes32 indexed researcherRef,
        Decision decision,
        bytes32 licenseRef,
        uint64 expiresAt
    );
    event JobEvent(
        bytes32 indexed jobId,
        bytes32 indexed requestId,
        JobEventType eventType,
        bytes32 resultHash
    );

    error NotPlatform();
    error DuplicateFingerprint(bytes32 fingerprint);
    error DatasetAlreadyRegistered(bytes32 datasetId);
    error UnknownDataset(bytes32 datasetId);
    error UnknownRequest(bytes32 requestId);
    error UnexpectedVersion(uint32 expected, uint32 received);
    error InvalidValue();

    modifier onlyPlatform() {
        if (msg.sender != platform) revert NotPlatform();
        _;
    }

    constructor() {
        platform = msg.sender;
    }

    function registerDataset(
        bytes32 datasetId,
        bytes32 fingerprint,
        bytes32 licenseRef,
        bytes32 ownerRef
    ) external onlyPlatform {
        if (datasetId == 0 || fingerprint == 0) revert InvalidValue();
        if (_datasets[datasetId].status != DatasetStatus.None) {
            revert DatasetAlreadyRegistered(datasetId);
        }
        if (_fingerprintHolder[fingerprint] != 0) revert DuplicateFingerprint(fingerprint);

        _fingerprintHolder[fingerprint] = datasetId;
        _datasets[datasetId] = Dataset(fingerprint, licenseRef, 1, DatasetStatus.Active);
        emit DatasetRegistered(datasetId, fingerprint, licenseRef, ownerRef);
    }

    /// @notice Records a new version. A license-only change keeps the same fingerprint.
    function recordVersion(
        bytes32 datasetId,
        bytes32 fingerprint,
        bytes32 licenseRef,
        uint32 versionNo
    ) external onlyPlatform {
        Dataset storage dataset = _knownDataset(datasetId);
        if (fingerprint == 0) revert InvalidValue();
        if (versionNo != dataset.versionNo + 1) {
            revert UnexpectedVersion(dataset.versionNo + 1, versionNo);
        }
        bytes32 holder = _fingerprintHolder[fingerprint];
        if (holder != 0 && holder != datasetId) revert DuplicateFingerprint(fingerprint);

        _fingerprintHolder[fingerprint] = datasetId;
        dataset.fingerprint = fingerprint;
        dataset.licenseRef = licenseRef;
        dataset.versionNo = versionNo;
        emit DatasetVersioned(datasetId, fingerprint, licenseRef, versionNo);
    }

    function setDatasetStatus(bytes32 datasetId, DatasetStatus status) external onlyPlatform {
        Dataset storage dataset = _knownDataset(datasetId);
        if (status == DatasetStatus.None) revert InvalidValue();
        dataset.status = status;
        emit DatasetStatusChanged(datasetId, status);
    }

    /// @param expiresAt End of the access period in Unix seconds; zero unless Approved.
    function recordDecision(
        bytes32 requestId,
        bytes32 datasetId,
        bytes32 researcherRef,
        Decision decision,
        bytes32 licenseRef,
        uint64 expiresAt
    ) external onlyPlatform {
        _knownDataset(datasetId);
        Access storage access = _access[requestId];
        bool approved = decision == Decision.Approved;
        if (requestId == 0 || decision == Decision.None || approved != (expiresAt != 0)) {
            revert InvalidValue();
        }
        if (access.datasetId != 0 && access.datasetId != datasetId) revert InvalidValue();

        access.datasetId = datasetId;
        access.decision = decision;
        access.expiresAt = expiresAt;
        emit AccessDecision(requestId, datasetId, researcherRef, decision, licenseRef, expiresAt);
    }

    /// @param resultHash SHA-256 of the model file; set only for Completed jobs.
    function recordJobEvent(
        bytes32 jobId,
        bytes32 requestId,
        JobEventType eventType,
        bytes32 resultHash
    ) external onlyPlatform {
        if (_access[requestId].decision == Decision.None) revert UnknownRequest(requestId);
        bool completed = eventType == JobEventType.Completed;
        if (jobId == 0 || eventType == JobEventType.None || completed != (resultHash != 0)) {
            revert InvalidValue();
        }
        emit JobEvent(jobId, requestId, eventType, resultHash);
    }

    function fingerprintExists(bytes32 fingerprint) external view returns (bool) {
        return _fingerprintHolder[fingerprint] != 0;
    }

    /// @notice True only while the latest decision is Approved, unexpired, on an Active dataset.
    function isApproved(bytes32 requestId) external view returns (bool) {
        Access storage access = _access[requestId];
        return
            access.decision == Decision.Approved &&
            block.timestamp < access.expiresAt &&
            _datasets[access.datasetId].status == DatasetStatus.Active;
    }

    function getDataset(
        bytes32 datasetId
    )
        external
        view
        returns (bytes32 fingerprint, bytes32 licenseRef, uint32 versionNo, DatasetStatus status)
    {
        Dataset storage dataset = _knownDataset(datasetId);
        return (dataset.fingerprint, dataset.licenseRef, dataset.versionNo, dataset.status);
    }

    function _knownDataset(bytes32 datasetId) private view returns (Dataset storage dataset) {
        dataset = _datasets[datasetId];
        if (dataset.status == DatasetStatus.None) revert UnknownDataset(datasetId);
    }
}
