// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @notice Subset of the Self Agent ID registry (SelfAgentRegistry) used by Nonce.
interface ISelfAgentRegistry {
    function hasHumanProof(uint256 agentId) external view returns (bool);
    function isProofFresh(uint256 agentId) external view returns (bool);
    function getHumanNullifier(uint256 agentId) external view returns (uint256);
}

/// @title NonceCampaign
/// @notice One promo campaign. Every claim is keyed on the Self human nullifier,
///         read straight from the Self registry — so many agents/wallets belonging
///         to one person collapse to a single claim. Rejections are recorded onchain
///         as events (not reverts) so they are visible on Celoscan.
/// @dev Funds never sit here: the treasury (Altana wallet) pays the reward via a
///      Textile FX USDT->cNGN fill after `claim` succeeds; `markPaid` links that fill.
contract NonceCampaign {
    enum RejectReason {
        None,
        Inactive,
        Expired,
        BudgetExhausted,
        BadCode,
        NoHumanProof,
        StaleProof,
        AlreadyClaimed,
        BadSignature, // set by the agent: request not signed by a registered Self agent
        SybilLimit // set by the agent: human runs more agents than the verifier allows
    }

    ISelfAgentRegistry public immutable registry;
    address public immutable merchant;
    address public operator; // the Nonce agent
    bytes32 public immutable codeHash;
    uint256 public immutable rewardAmount; // USDT units (6 decimals)
    address public immutable payoutToken; // cNGN
    uint64 public immutable endsAt;
    uint256 public budgetRemaining;
    bool public active = true;

    mapping(uint256 humanId => bool) public claimed;
    mapping(uint256 humanId => bytes32) public payoutTx;
    uint256 public claimCount;

    event Claimed(uint256 indexed humanId, uint256 indexed agentId, address indexed recipient, uint256 reward, bytes32 orderRef);
    event ClaimRejected(uint256 indexed agentId, RejectReason reason);
    event Paid(uint256 indexed humanId, bytes32 fxTxHash, uint256 cngnAmount);
    event OperatorChanged(address operator);
    event Closed();

    error NotOperator();
    error NotMerchant();
    error NotClaimed();

    modifier onlyOperator() {
        if (msg.sender != operator) revert NotOperator();
        _;
    }

    modifier onlyMerchant() {
        if (msg.sender != merchant) revert NotMerchant();
        _;
    }

    constructor(
        ISelfAgentRegistry _registry,
        address _operator,
        bytes32 _codeHash,
        uint256 _rewardAmount,
        uint256 _budget,
        address _payoutToken,
        uint64 _endsAt
    ) {
        registry = _registry;
        merchant = msg.sender;
        operator = _operator;
        codeHash = _codeHash;
        rewardAmount = _rewardAmount;
        budgetRemaining = _budget;
        payoutToken = _payoutToken;
        endsAt = _endsAt;
    }

    /// @notice Pure eligibility check, for the agent to call before any money moves.
    function check(string calldata code, uint256 agentId) public view returns (RejectReason, uint256 humanId) {
        if (!active) return (RejectReason.Inactive, 0);
        if (block.timestamp > endsAt) return (RejectReason.Expired, 0);
        if (budgetRemaining < rewardAmount) return (RejectReason.BudgetExhausted, 0);
        if (keccak256(bytes(code)) != codeHash) return (RejectReason.BadCode, 0);
        if (!registry.hasHumanProof(agentId)) return (RejectReason.NoHumanProof, 0);
        if (!registry.isProofFresh(agentId)) return (RejectReason.StaleProof, 0);
        humanId = registry.getHumanNullifier(agentId);
        if (claimed[humanId]) return (RejectReason.AlreadyClaimed, humanId);
        return (RejectReason.None, humanId);
    }

    /// @notice Record a claim for the human behind `agentId`, or record the rejection.
    /// @param orderRef the purchase this promo was applied to (e.g. the x402 settlement tx hash).
    /// @return ok true if the claim was accepted and the reward should be paid.
    function claim(string calldata code, uint256 agentId, address recipient, bytes32 orderRef)
        external
        onlyOperator
        returns (bool ok)
    {
        (RejectReason reason, uint256 humanId) = check(code, agentId);
        if (reason != RejectReason.None) {
            emit ClaimRejected(agentId, reason);
            return false;
        }
        claimed[humanId] = true;
        budgetRemaining -= rewardAmount;
        claimCount++;
        emit Claimed(humanId, agentId, recipient, rewardAmount, orderRef);
        return true;
    }

    /// @notice Record a rejection the agent detected offchain (bad signature, sybil limit),
    ///         so every refused attempt is visible onchain, not just contract-level ones.
    function reject(uint256 agentId, RejectReason reason) external onlyOperator {
        emit ClaimRejected(agentId, reason);
    }

    /// @notice Link the Textile FX fill that paid this human.
    function markPaid(uint256 humanId, bytes32 fxTxHash, uint256 cngnAmount) external onlyOperator {
        if (!claimed[humanId]) revert NotClaimed();
        payoutTx[humanId] = fxTxHash;
        emit Paid(humanId, fxTxHash, cngnAmount);
    }

    function setOperator(address _operator) external onlyMerchant {
        operator = _operator;
        emit OperatorChanged(_operator);
    }

    function close() external onlyMerchant {
        active = false;
        emit Closed();
    }
}
