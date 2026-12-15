<div align="center">

# ⚡ FLOP Autofarm

**An automation loop for the FLOP testnet: claim faucet FLOP → pick an offer → run an inference session → settle / refund → repeat.**

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
[![Node.js](https://img.shields.io/badge/Node.js-22%2B-339933?logo=node.js&logoColor=white)](https://nodejs.org/)
[![PRs Welcome](https://img.shields.io/badge/PRs-welcome-brightgreen.svg)](#contributing)
[![GitHub stars](https://img.shields.io/github/stars/duoduoliuping/flop-autofarm?style=social)](https://github.com/duoduoliuping/flop-autofarm/stargazers)

[中文](README.md) · If this saves you time, a **Star ⭐** is the best way to support it.

</div>

> ⚠️ **For the FLOP testnet only.** Testnet FLOP has no value and is not a mainnet asset. Use your own wallet, follow the official FLOP rules and rate limits, and do not abuse the faucet. This is an unofficial community project, not affiliated with FLOP Labs, with no guarantee of rewards or airdrops.

---

## What it does

```
faucet claim → pick a live offer → run @flop-labs/cli session →
settle / refund expired channel → wait for the next window
```

Safety features:

- **Local signing** — your mnemonic / keystore never leaves your machine.
- **Voucher status** — `probe` and `vouchers` read Agent Vouchers from FLOPScan.
- **Local miner scoring** — tracks each miner's successes / failures; recent failing miners cool down and are avoided.
- **Backoff** — honors `Retry-After` on HTTP 429.
- **Fee guard** — skips spending when the fee multiplier is above a threshold (default 50x).
- **Committed-channel guard** — stops retrying if a failed session still reduced the balance, so it does not burn fees on repeated attempts.
- **Auto refund** — checks open channels and submits `computeChannel.timeout` once expired.
- **Single-instance lock** and detailed logs under `logs/`.

## Quick start

Requirements: Node.js 22+ and an sr25519 keystore for the FLOP testnet. To install Node.js, download the LTS installer from [nodejs.org](https://nodejs.org/), run it, reopen your terminal, and check `node -v` (must be v22 or newer).

```bash
git clone https://github.com/duoduoliuping/flop-autofarm.git
cd flop-autofarm
npm install
```

Generate a keystore (or set `FLOP_KEYSTORE` to an existing one):

```bash
export FLOP_PW='a-strong-local-password'   # PowerShell: $env:FLOP_PW = "a-strong-local-password"
npm run keygen
```

Create `.env` from `.env.example`:

```dotenv
FLOP_PW=your-password
FLOP_KEYSTORE=keystore.json
```

Or put the password on the first line of `.flop-pw`. `.env`, `.flop-pw`, and `keystore.json` are gitignored.

Check everything, then run:

```bash
npm run probe
npm run vouchers
npm run farm -- --dry-run

npm run claim
npm run claim -- --watch
npm run farm
```

Other commands:

```bash
npm run claim -- --async
npm run refund
npm run refund -- --watch
npm run probe -- --json
npm run vouchers -- --json
npm run vouchers -- --address 5...
```

## Configuration

Environment variables override `.env` values, which override the defaults.

| Variable | Default | Description |
| --- | --- | --- |
| `FLOP_PW` | — | Keystore password |
| `FLOP_KEYSTORE` | `keystore.json` | Path to the encrypted keystore |
| `FLOP_PW_FILE` | `.flop-pw` | Password file used when `FLOP_PW` is unset |
| `FLOP_MNEMONIC` | — | Mnemonic mode for `claim` / `probe` / `refund`; `farm` needs a keystore |
| `FLOP_INDEXER_URL` | `https://flopmesh.com` | Offer / miner indexer |
| `FLOP_LOG_DIR` | `logs` | Log directory |
| `MAX_ESCROW` | `9` | Maximum escrow per session |
| `MIN_BALANCE` | `0.7` | Do not spend below this balance |
| `BALANCE_RESERVE` | `0.15` | Balance kept aside when opening a session |
| `CLAIM_GAP` | `180` | Minimum seconds between claim attempts |
| `DAILY_WAIT_HOURS` | `24` | Wait after a successful claim |
| `SPEND_ATTEMPTS` | `20` | Max session attempts per round |
| `SPEND_INTERVAL` | `30` | Wait when no offer is available |
| `OFFER_MIN_GAP` | `15` | Wait between failed sessions |
| `MAX_FEE_MULTIPLIER` | `50` | Skip spending above this multiplier |
| `MAX_TOKENS` | `128` | Max completion tokens |
| `SESSION_TIMEOUT` | `540` | Session timeout in seconds |
| `REFUND_BEFORE_SPEND` | `1` | Set to `0` to disable the pre-spend refund check |
| `MINER_FAILURE_COOLDOWN` | `7200` | Seconds before a failed miner is eligible again (doubles on consecutive failures) |
| `MINER_MAX_COOLDOWN` | `43200` | Maximum miner cooldown in seconds |
| `PROMPT` | `Summarize Merkle proofs in two sentences.` | Prompt used for inference |

## Security

- Never commit `keystore.json`, `.env`, `.flop-pw`, or `logs/`; they are gitignored.
- Private keys are used locally for signing. The official CLI reads the keystore; this repo does not upload it.
- Use a dedicated testnet wallet, not one holding real assets.
- Do not modify the scripts to bypass faucet cooldowns, queues, or IP rate limits.

## Troubleshooting

| Symptom | What to do |
| --- | --- |
| `faucet_busy` / `503` | Faucet queue is full or low on balance; the loop retries later |
| `rate limited, sleep ...` | Normal 429 handling; the script honors `Retry-After` |
| `fee multiplier ... skip spend` | Chain fees are high; wait for the next round |
| `no affordable fresh offer` | No offer matches price/expiry/capacity; retry later |
| `indexer HTTP 503` | Explorer indexer is temporarily down; `farm` logs it and continues, `refund` needs a retry |
| `voucher query failed` / `explorer HTTP 503` | FLOPScan is temporarily unavailable; retry later. The farm loop is not blocked. |
| `Keystore password missing` | Set `FLOP_PW` or create `.flop-pw` |
| `@flop-labs/cli is not installed` | Run `npm install` in the repo root |
| `EBADENGINE` warning | Upgrade to Node 22 or newer |

## Contributing

Issues and PRs are welcome. Please redact keystores, passwords, mnemonics, private keys, and sensitive log lines before posting logs.

## License

[MIT](LICENSE)
