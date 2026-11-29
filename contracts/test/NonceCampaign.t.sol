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
    uint256 constant REWARD = 1_300_000; // 1.30 USDT

    uint256 constant AMARA_AGENT_1 = 1;
    uint256 constant AMARA_AGENT_2 = 2;
    uint256 constant BOB_AGENT = 3;
    uint256 constant FARMER_AGENT = 4; // no human proof

    event ClaimRejected(uint256 indexed agentId, NonceCampaign.RejectReason reason);

    function setUp() public {
        reg = new MockRegistry();
        reg.setAgent(AMARA_AGENT_1, 111, true);
        reg.setAgent(AMARA_AGENT_2, 111, true); // same human, second agent
        reg.setAgent(BOB_AGENT, 222, true);
        c = new NonceCampaign(
            reg, op, keccak256("NEW2000"), REWARD, REWARD * 3, address(0xC0), uint64(block.timestamp + 7 days)
        );
    }

    function _claim(uint256 agentId) internal returns (bool) {
        vm.prank(op);
        return c.claim("NEW2000", agentId, amara, bytes32(0));
    }

    function test_realHumanPaidOnce() public {
        assertTrue(_claim(AMARA_AGENT_1));
        assertTrue(c.claimed(111));
        assertEq(c.budgetRemaining(), REWARD * 2);
    }

    function test_secondAgentSameHumanRejected() public {
        _claim(AMARA_AGENT_1);
        vm.expectEmit(true, false, false, true);
        emit ClaimRejected(AMARA_AGENT_2, NonceCampaign.RejectReason.AlreadyClaimed);
        assertFalse(_claim(AMARA_AGENT_2));
        assertEq(c.budgetRemaining(), REWARD * 2);
    }

    function test_farmerWithoutProofRejected() public {
        vm.expectEmit(true, false, false, true);
        emit ClaimRejected(FARMER_AGENT, NonceCampaign.RejectReason.NoHumanProof);
        assertFalse(_claim(FARMER_AGENT));
    }

    function test_staleProofRejected() public {
        reg.setAgent(5, 333, false);
        assertFalse(_claim(5));
    }

    function test_differentHumanPaid() public {
        _claim(AMARA_AGENT_1);
        assertTrue(_claim(BOB_AGENT));
        assertEq(c.claimCount(), 2);
    }

    function test_badCodeRejected() public {
        vm.prank(op);
        assertFalse(c.claim("WRONG", BOB_AGENT, amara, bytes32(0)));
    }

    function test_budgetExhausted() public {
        reg.setAgent(6, 444, true);
        reg.setAgent(7, 555, true);
        _claim(AMARA_AGENT_1);
        _claim(BOB_AGENT);
        _claim(6);
        assertFalse(_claim(7));
    }

    function test_expiredAndClosed() public {
        vm.warp(block.timestamp + 8 days);
        assertFalse(_claim(BOB_AGENT));
    }

    function test_onlyOperator() public {
        vm.expectRevert(NonceCampaign.NotOperator.selector);
        c.claim("NEW2000", BOB_AGENT, amara, bytes32(0));
    }

    function test_merchantClose() public {
        c.close();
        assertFalse(_claim(BOB_AGENT));
    }

    function test_markPaid() public {
        _claim(AMARA_AGENT_1);
        vm.prank(op);
        c.markPaid(111, bytes32(uint256(0xbeef)), 2000e6);
        assertEq(c.payoutTx(111), bytes32(uint256(0xbeef)));
        vm.prank(op);
        vm.expectRevert(NonceCampaign.NotClaimed.selector);
        c.markPaid(222, bytes32(0), 0);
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
