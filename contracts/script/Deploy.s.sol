// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Script, console} from "forge-std/Script.sol";
import {NonceCampaign, ISelfAgentRegistry} from "../src/NonceCampaign.sol";

/// forge script script/Deploy.s.sol --rpc-url $RPC_URL --private-key $MERCHANT_KEY --broadcast
contract Deploy is Script {
    function run() external {
        address registry = vm.envAddress("SELF_REGISTRY");
        address operator = vm.envAddress("OPERATOR");
        string memory code = vm.envString("PROMO_CODE");
        uint256 reward = vm.envUint("REWARD_USDT"); // 6 decimals
        uint256 budget = vm.envUint("BUDGET_USDT");
        address payoutToken = vm.envAddress("PAYOUT_TOKEN");
        uint64 endsAt = uint64(block.timestamp + vm.envUint("DURATION_SECONDS"));

        vm.startBroadcast();
        NonceCampaign c = new NonceCampaign(
            ISelfAgentRegistry(registry), operator, keccak256(bytes(code)), reward, budget, payoutToken, endsAt
        );
        vm.stopBroadcast();
        console.log("NonceCampaign:", address(c));
    }
}
