// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @notice Subset of the Self Agent ID registry (SelfAgentRegistry) used by Nonce.
interface ISelfAgentRegistry {
    function hasHumanProof(uint256 agentId) external view returns (bool);
    function isProofFresh(uint256 agentId) external view returns (bool);
    function getHumanNullifier(uint256 agentId) external view returns (uint256);
}

/// @title NonceCampaign
/// @notice A merchant's rewards programme for agent customers, keyed on the Self human nullifier
///         (read straight from the Self registry), so all of one person's agents and wallets count as one.
///         Two rules:
///           - Welcome: a promo code refunds a human's first `welcomeMax` purchases. Farmable without
///             Self (new wallet = new customer); with Self it is once per real person.
///           - Loyalty: every `loyaltyEvery`-th purchase by the same human earns a reward, counted
///             across all of their agents.
///         Every purchase, reward and refusal is recorded onchain (refusals as events, not reverts).
/// @dev Funds never sit here: the merchant's Altana wallet pays each reward after the operator records it,
///      and `markPaid` links the payout tx.
contract NonceCampaign {
    enum RejectReason {
        None,
        Inactive,
        Expired,
        BudgetExhausted,
        BadCode,
        NoHumanProof,
        StaleProof,
        AlreadyClaimed, // this human has used all their welcome rewards
        BadSignature, // set by the agent: request not signed by a registered Self agent
        SybilLimit // set by the agent: human runs more agents than the verifier allows
    }

    enum Kind {
        None,
        Welcome,
        Loyalty
    }

    ISelfAgentRegistry public immutable registry;
    address public immutable merchant;
    address public operator; // the Nonce agent
    bytes32 public immutable codeHash;
    uint256 public immutable welcomeReward; // USD₮ units (6 decimals)
    uint256 public immutable welcomeMax; // welcome rewards per human
    uint256 public immutable loyaltyReward; // USD₮ units
    uint256 public immutable loyaltyEvery; // every n-th purchase per human
    uint64 public immutable endsAt;
    uint256 public budgetRemaining;
    bool public active = true;

    mapping(uint256 humanId => uint256) public purchasesOf;
    mapping(uint256 humanId => uint256) public welcomeUsed;
    mapping(uint256 claimId => uint256) public humanOf;
    mapping(uint256 claimId => bytes32) public payoutTx;
    uint256 public claimCount; // reward ids start at 1
    uint256 public purchaseCount;

    event Purchased(uint256 indexed humanId, uint256 indexed agentId, uint256 nth, bytes32 orderRef);
    event Claimed(
        uint256 indexed claimId,
        uint256 indexed humanId,
        uint256 indexed agentId,
        Kind kind,
        address recipient,
        uint256 reward,
        uint256 nth,
        bytes32 orderRef
    );
    event ClaimRejected(uint256 indexed agentId, RejectReason reason);
    event Paid(uint256 indexed claimId, uint256 indexed humanId, bytes32 payoutTx, uint256 amountOut);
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
        uint256 _welcomeReward,
        uint256 _welcomeMax,
        uint256 _loyaltyReward,
        uint256 _loyaltyEvery,
        uint256 _budget,
        uint64 _endsAt
    ) {
        registry = _registry;
        merchant = msg.sender;
        operator = _operator;
        codeHash = _codeHash;
        welcomeReward = _welcomeReward;
        welcomeMax = _welcomeMax;
        loyaltyReward = _loyaltyReward;
        loyaltyEvery = _loyaltyEvery == 0 ? type(uint256).max : _loyaltyEvery;
        budgetRemaining = _budget;
        endsAt = _endsAt;
    }

    /// @notice Preview what the human behind `agentId` would get for their next purchase (no gas).
    /// @param code promo code applied with this purchase ("" for none).
    /// @return reason why no welcome reward applies (None if it does, or if no code was given)
    /// @return humanId the Self human nullifier (0 if the agent has no valid human proof)
    /// @return kind the reward the next purchase would earn
    function check(string calldata code, uint256 agentId)
        public
        view
        returns (RejectReason reason, uint256 humanId, Kind kind)
    {
        if (!active) return (RejectReason.Inactive, 0, Kind.None);
        if (block.timestamp > endsAt) return (RejectReason.Expired, 0, Kind.None);
        if (!registry.hasHumanProof(agentId)) return (RejectReason.NoHumanProof, 0, Kind.None);
        if (!registry.isProofFresh(agentId)) return (RejectReason.StaleProof, 0, Kind.None);
        humanId = registry.getHumanNullifier(agentId);

        if (bytes(code).length != 0) {
            if (keccak256(bytes(code)) != codeHash) reason = RejectReason.BadCode;
            else if (welcomeUsed[humanId] >= welcomeMax) reason = RejectReason.AlreadyClaimed;
            else if (budgetRemaining < welcomeReward) reason = RejectReason.BudgetExhausted;
            else return (RejectReason.None, humanId, Kind.Welcome);
        }
        if ((purchasesOf[humanId] + 1) % loyaltyEvery == 0) {
            if (budgetRemaining < loyaltyReward) return (RejectReason.BudgetExhausted, humanId, Kind.None);
            return (reason, humanId, Kind.Loyalty);
        }
        return (reason, humanId, Kind.None);
    }

    /// @notice Record a paid purchase by the human behind `agentId`, and the reward it earns (if any).
    /// @param orderRef the purchase (e.g. the x402 settlement tx hash).
    /// @return claimId the reward to pay (0 = none); pay it, then `markPaid(claimId, ...)`.
    function purchase(string calldata code, uint256 agentId, address recipient, bytes32 orderRef)
        external
        onlyOperator
        returns (uint256 claimId, Kind kind)
    {
        RejectReason reason;
        uint256 humanId;
        (reason, humanId, kind) = check(code, agentId);
        if (humanId == 0) {
            emit ClaimRejected(agentId, reason);
            return (0, Kind.None);
        }
        uint256 nth = ++purchasesOf[humanId];
        purchaseCount++;
        emit Purchased(humanId, agentId, nth, orderRef);
        if (reason != RejectReason.None) emit ClaimRejected(agentId, reason);
        if (kind == Kind.None) return (0, Kind.None);

        uint256 reward = kind == Kind.Welcome ? welcomeReward : loyaltyReward;
        if (kind == Kind.Welcome) welcomeUsed[humanId]++;
        budgetRemaining -= reward;
        claimId = ++claimCount;
        humanOf[claimId] = humanId;
        emit Claimed(claimId, humanId, agentId, kind, recipient, reward, nth, orderRef);
    }

    /// @notice Welcome rewards this human has left, and purchases until their next loyalty reward.
    function statusOf(uint256 humanId) external view returns (uint256 welcomeLeft, uint256 purchases, uint256 untilLoyalty) {
        purchases = purchasesOf[humanId];
        uint256 used = welcomeUsed[humanId];
        welcomeLeft = used >= welcomeMax ? 0 : welcomeMax - used;
        untilLoyalty = loyaltyEvery == type(uint256).max ? 0 : loyaltyEvery - (purchases % loyaltyEvery);
    }

    /// @notice Record a rejection the agent detected offchain (bad signature, sybil limit),
    ///         so every refused attempt is visible onchain, not just contract-level ones.
    function reject(uint256 agentId, RejectReason reason) external onlyOperator {
        emit ClaimRejected(agentId, reason);
    }

    /// @notice Link the payout tx (Altana refund or Textile FX fill) that paid this reward.
    function markPaid(uint256 claimId, bytes32 txHash, uint256 amountOut) external onlyOperator {
        uint256 humanId = humanOf[claimId];
        if (humanId == 0) revert NotClaimed();
        payoutTx[claimId] = txHash;
        emit Paid(claimId, humanId, txHash, amountOut);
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
