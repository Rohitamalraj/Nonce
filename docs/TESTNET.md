# Celo Sepolia rehearsal (chain 11142220)

Explorer: https://celo-sepolia.blockscout.com

| Step | Result | Tx |
|---|---|---|
| Campaign v1 deployed | `0x6e97A94Aa7EB8ba3d22DA0d82Cb79F000e3709Bc` | — |
| Farmer: unsigned request | `ClaimRejected(BadSignature)` | 0xb0beb217c7f2802e5462a2d4509f9a10632606ceba00ded5a93087e9d3c6a22a |
| Agent not registered with Self | `ClaimRejected(NoHumanProof)` | 0x39ea857bdb16c31931ec85706fc070b758e5149775312d945f6cfce40b1c5d8c |
| Same human claims twice | `ClaimRejected(AlreadyClaimed)` | 0xeb7a5ac88f115f1d6ae1be530296ef4930ae9fc5084a31aac421d043cb4e7804 |
| Campaign v2 deployed | `0xc9904E43b2E80bDD6F404c21941b6A33386DdD17` | — |
| Altana session granted (transfer-only, capped, expiring) | granted | 0x513c5a1174ecf6c40c5e7e1f4f78ce7a1b00c427be24ec9183f9a12e72ca5901 |
| Verified human (Self agent 104) redeems | claim | 0x309400d1f8e203d7f948fd8eee7363b2e9b64e5e2463723b0b4474a592c631c1 |
| → Altana session pulls 1.3 USDC from treasury | treasury pull | 0xc6e8f2bd36e82ae0f501939293abb7342b29955d8e4f3c91fd32c142dc054425 |
| → FX (mock on testnet: Textile has no Celo testnet) → `markPaid` | paid | 0x3385451a66d29ef3c99e791275dec4bbb2fe1bf362bf08d4e09eb1150aa6627d |
| x402: buyer pays 0.01 USDC for `/api/human-check/104` | settled | 0x32e38dfec0265853a493181cb5c6077c060fd17db7660fcdebd9882ff655c738 |
| Altana session revoked (one tx) | revoked | 0xff12530e392eb7e1233b5efe785b4154a136f2b860bc0553d4b35585dbec6ffb |
| Agent tries to pull after revoke | relay refuses: "Key hash … is unknown" | — |

| Claim page: same human registers a 2nd agent | `ClaimRejected(SybilLimit)` | 0x46c42894ef5092b9afb3dac96fe3f1699ab8c834bdd7ba1d461c204ea153862b |

Self agent: `GET https://agent-api.self.xyz/api/agent/info/11142220/104` → `isVerified: true`.
