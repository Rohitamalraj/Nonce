// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {NonceCampaign, ISelfAgentRegistry} from "../src/NonceCampaign.sol";

contract MockRegistry is ISelfAgentRegistry {
    mapping(uint256 => uint256) public nullifierOf;
    mapping(uint256 => bool) public fresh;

    function setAgent(uint256 agentId, uint256 nullifier, bool isFresh) external {
        nullifierOf[agentId] = nullifier;
        fresh[agentId] = isFresh;
    }

    function hasHumanProof(uint256 agentId) external view returns (bool) {
        return nullifierOf[agentId] != 0;
    }

    function isProofFresh(uint256 agentId) external view returns (bool) {
        return fresh[agentId];
    }

    function getHumanNullifier(uint256 agentId) external view returns (uint256) {
        return nullifierOf[agentId];
    }
}

contract NonceCampaignTest is Test {
    MockRegistry reg;
    NonceCampaign c;
    address op = address(0xA11CE);
    address amara = address(0xA3A3A);
    uint256 constant WELCOME = 50_000; // 0.05 USD₮ refund (query price)
    uint256 constant LOYALTY = 1_000_000; // 1 USD₮ in local currency
    uint256 constant BUDGET = 10_000_000;

    uint256 constant AMARA_1 = 1;
    uint256 constant AMARA_2 = 2; // same human, second agent
    uint256 constant BOB = 3;
    uint256 constant FARMER = 4; // no human proof

    event ClaimRejected(uint256 indexed agentId, NonceCampaign.RejectReason reason);

    function setUp() public {
        reg = new MockRegistry();
        reg.setAgent(AMARA_1, 111, true);
        reg.setAgent(AMARA_2, 111, true);
        reg.setAgent(BOB, 222, true);
        c = new NonceCampaign(reg, op, keccak256("WELCOME3"), WELCOME, 3, LOYALTY, 7, BUDGET, uint64(block.timestamp + 7 days));
    }

    function _buy(uint256 agentId, string memory code) internal returns (uint256 id, NonceCampaign.Kind kind) {
        vm.prank(op);
        return c.purchase(code, agentId, amara, bytes32(0));
    }

    function test_welcomeThreePerHumanAcrossAgents() public {
        for (uint256 i = 1; i <= 3; i++) {
            (uint256 id, NonceCampaign.Kind k) = _buy(i % 2 == 0 ? AMARA_2 : AMARA_1, "WELCOME3");
            assertEq(id, i);
            assertEq(uint256(k), uint256(NonceCampaign.Kind.Welcome));
        }
        vm.expectEmit(true, false, false, true);
        emit ClaimRejected(AMARA_2, NonceCampaign.RejectReason.AlreadyClaimed);
        (uint256 id4,) = _buy(AMARA_2, "WELCOME3");
        assertEq(id4, 0);
        assertEq(c.budgetRemaining(), BUDGET - 3 * WELCOME);
        (uint256 idBob,) = _buy(BOB, "WELCOME3"); // a different human still gets theirs
        assertEq(idBob, 4);
    }

    function test_loyaltyEverySeventhAcrossAgents() public {
        for (uint256 i = 1; i <= 14; i++) {
            (uint256 id, NonceCampaign.Kind k) = _buy(i % 2 == 0 ? AMARA_2 : AMARA_1, "");
            if (i % 7 == 0) {
                assertEq(uint256(k), uint256(NonceCampaign.Kind.Loyalty));
                assertGt(id, 0);
            } else {
                assertEq(id, 0);
            }
        }
        assertEq(c.purchasesOf(111), 14);
        assertEq(c.budgetRemaining(), BUDGET - 2 * LOYALTY);
        (, uint256 purchases, uint256 until) = c.statusOf(111);
        assertEq(purchases, 14);
        assertEq(until, 7);
    }

    function test_welcomePurchasesCountTowardLoyalty() public {
        for (uint256 i = 1; i <= 6; i++) _buy(AMARA_1, i <= 3 ? "WELCOME3" : "");
        (, NonceCampaign.Kind k) = _buy(AMARA_1, "");
        assertEq(uint256(k), uint256(NonceCampaign.Kind.Loyalty));
    }

    function test_farmerWithoutProofRejected() public {
        vm.expectEmit(true, false, false, true);
        emit ClaimRejected(FARMER, NonceCampaign.RejectReason.NoHumanProof);
        (uint256 id,) = _buy(FARMER, "WELCOME3");
        assertEq(id, 0);
        assertEq(c.purchaseCount(), 0);
    }

    function test_staleProofRejected() public {
        reg.setAgent(5, 333, false);
        (uint256 id,) = _buy(5, "WELCOME3");
        assertEq(id, 0);
    }

    function test_badCodeStillCountsPurchase() public {
        vm.expectEmit(true, false, false, true);
        emit ClaimRejected(BOB, NonceCampaign.RejectReason.BadCode);
        (uint256 id,) = _buy(BOB, "WRONG");
        assertEq(id, 0);
        assertEq(c.purchasesOf(222), 1);
    }

    function test_budgetExhausted() public {
        NonceCampaign small =
            new NonceCampaign(reg, op, keccak256("WELCOME3"), WELCOME, 3, LOYALTY, 7, WELCOME, uint64(block.timestamp + 7 days));
        vm.startPrank(op);
        (uint256 a,) = small.purchase("WELCOME3", AMARA_1, amara, bytes32(0));
        (uint256 b,) = small.purchase("WELCOME3", BOB, amara, bytes32(0));
        vm.stopPrank();
        assertEq(a, 1);
        assertEq(b, 0);
    }

    function test_expired() public {
        vm.warp(block.timestamp + 8 days);
        (uint256 id,) = _buy(BOB, "WELCOME3");
        assertEq(id, 0);
    }

    function test_onlyOperator() public {
        vm.expectRevert(NonceCampaign.NotOperator.selector);
        c.purchase("WELCOME3", BOB, amara, bytes32(0));
    }

    function test_merchantClose() public {
        c.close();
        (uint256 id,) = _buy(BOB, "WELCOME3");
        assertEq(id, 0);
        vm.prank(op);
        vm.expectRevert(NonceCampaign.NotMerchant.selector);
        c.close();
    }

    function test_markPaid() public {
        _buy(AMARA_1, "WELCOME3");
        vm.prank(op);
        c.markPaid(1, bytes32(uint256(0xbeef)), 50_000);
        assertEq(c.payoutTx(1), bytes32(uint256(0xbeef)));
        vm.prank(op);
        vm.expectRevert(NonceCampaign.NotClaimed.selector);
        c.markPaid(2, bytes32(0), 0);
    }

    function test_agentRecordedRejection() public {
        vm.expectEmit(true, false, false, true);
        emit ClaimRejected(0, NonceCampaign.RejectReason.BadSignature);
        vm.prank(op);
        c.reject(0, NonceCampaign.RejectReason.BadSignature);
        vm.expectRevert(NonceCampaign.NotOperator.selector);
        c.reject(0, NonceCampaign.RejectReason.BadSignature);
    }
}
