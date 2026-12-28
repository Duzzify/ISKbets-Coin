# ISKBets Coin (ISKB)

A community coin for the ISKBets Discord server, on its own proof-of-work blockchain. Members get ISKB by mining or from the project. It has no market price today.

- Website and miner download: https://iskbets.com
- Block explorer: https://iskbets.com/explorer
- Treasury and supply figures: https://iskbets.com/treasury

## Network

| | |
|---|---|
| Chain ID | 4752387 (`0x488403`) |
| Symbol | ISKB, 18 decimals |
| RPC | `https://iskbets.com/api/public/rpc` |
| Algorithm | Ethash (not Etchash) |
| Block time | About 13 seconds. The difficulty adjusts at every block. |
| Node | Unmodified [core-geth](https://github.com/etclabscore/core-geth) v1.12.23 |
| Genesis hash | `0xb6bc50536ce2f1d4596060421fe8f9ba6f4fde228f470c2f5f35757e845abc36` |

The RPC serves wallets: balances, fees and plain transfers. It is not a full node API and does not accept smart contract deployments.

## Supply

| | ISKB | |
|---|---|---|
| Project | 50,000,000 | Created in the first block, `0x1A58b66b0cBF19D76Cd0Ee2d4FaB41EF760f106D` |
| Founder | 20,000,000 | Created in the first block, not locked, `0xfD6E72079750cdC0DF60C24b5b6Df885B364AB9F` |
| Block rewards | about 28,999,095 | Fixed schedule in `genesis.json` |
| Uncle rewards | about 1,000,000 set aside | An estimate, see below |

The block reward starts at 1.933333 ISKB. There are no halvings. It drops by 16% every 2,400,000 blocks, roughly once a year, and becomes zero at block 144,000,000. Every node checks the schedule.

The supply is designed to stay within 100 million ISKB. Uncle rewards are paid when two computers find a block at the same time. They are not capped by the protocol, so the total could pass 100 million slightly if more than about 4% of all blocks include an uncle.

Coins spent in the Discord shop are sent to `0x000000000000000000000000000000000000dEaD`, where nobody can use them.

## wISKB on Base

Wrapped ISKB (wISKB) is an ERC-20 token on Base. One wISKB stands for one ISKB locked by the project, and it can be converted back at https://iskbets.com/swap for a fee of 100 ISKB each way.

| | |
|---|---|
| Contract | [`0x4CEed71F4950E8C9B00252385ad54c6F4b355B18`](https://basescan.org/address/0x4CEed71F4950E8C9B00252385ad54c6F4b355B18) |
| Verified source | [Sourcify](https://repo.sourcify.dev/8453/0x4CEed71F4950E8C9B00252385ad54c6F4b355B18) |
| Vault on the ISKB chain | `0x64Af22F4c18E0ddC2b197aAB2a4c84Be0a399bc0` |
| Built with | Solidity 0.8.30, optimizer 200 runs, EVM version cancun, OpenZeppelin Contracts 5.4 |
| Limit | 500,000 new wISKB per day (UTC). The owner can change it. |

What to know before you use it:

- It is a custodial bridge. The project holds the vault and runs the server that creates wISKB. The contract cannot check the ISKB chain by itself, so holders trust the project.
- The owner can pause conversions, change the daily limit and replace the server's address. The owner cannot freeze, tax or take anyone's wISKB.
- The contract has not been audited by a third party.

## What is in this repository

| Folder | Contents |
|---|---|
| `miner/` | The complete miner, the same program as in Mine-ISKB.zip |
| `miner/genesis.json` | The rules of the chain |
| `miner/regler.mjs` | How the rules and the reward schedule were calculated |
| `contract/WrappedISKB.sol` | The wISKB contract on Base |
| `website/iskb-kedja.ts` | How the website checks every block it receives: format, parent, difficulty, proof-of-work target and transaction root. Miners run the full check |
| `website/iskb-explorer.ts`, `Explorer.tsx` | The block explorer |

The Discord bot, the converter server and the rest of the website are not included. Some file and variable names are in Swedish, because the project started there.

## Mining

You need Windows 10 or 11 (64-bit), 3 GB of free disk space and a wallet that can add custom networks, such as MetaMask or Rabby.

1. Download Mine-ISKB.zip from the website and extract it.
2. Double-click `start.bat`. The first time, it downloads Node.js from npm and core-geth from its GitHub releases, and checks both against fixed SHA-256 hashes.
3. Type `yes` and paste your 0x address. Never enter your secret recovery phrase.

Miners connect directly to each other and can see each other's IP addresses.

The miner uses the address `iskbets.lovable.app`. It is the same website as iskbets.com.

## How decentralized is it?

Every miner keeps the full chain and checks every block. But this is a small network. The website helps miners find each other, keeps a backup copy of the chain and confirms the latest block, which miners then build on. With few miners, the chain is not protected against someone with a lot of computing power. Treat it as a hobby project.

## License

[MIT](LICENSE) for the files in this repository. core-geth and Node.js have their own licenses.
