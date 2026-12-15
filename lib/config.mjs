import './env.mjs';
import { resolve } from 'node:path';

const env = (name, fallback) => process.env[name] ?? fallback;

function numberEnv(name, fallback) {
  const raw = process.env[name];
  if (raw === undefined || raw === '') return fallback;
  const value = Number(raw);
  if (!Number.isFinite(value)) throw new Error(`${name} must be a number, got: ${raw}`);
  return value;
}

const seconds = (name, fallback) => numberEnv(name, fallback) * 1000;
const hours = (name, fallback) => numberEnv(name, fallback) * 3600 * 1000;
const trimSlash = (value) => value.replace(/\/+$/, '');

export const config = {
  genesis:
    env('FLOP_GENESIS', '0x918abd58fb16306b30ef3886514cfaebffecb4de43e82b6f8ec4795c43cfd800'),
  rpc: env('FLOP_RPC', 'https://testnet.flop.network'),
  ws: env('FLOP_WS', 'wss://testnet.flop.network'),
  faucetBase: trimSlash(env('FLOP_FAUCET_URL', 'https://faucet.flop.network')),
  indexer: trimSlash(env('FLOP_INDEXER_URL', 'https://flopmesh.com')),
  explorer: trimSlash(env('FLOP_EXPLORER_URL', 'https://testnet.flopscan.io')),
  keystore: resolve(env('FLOP_KEYSTORE', 'keystore.json')),
  passwordFile: resolve(env('FLOP_PW_FILE', '.flop-pw')),
  logDir: resolve(env('FLOP_LOG_DIR', 'logs')),
};

export const endpoints = {
  claim: `${config.faucetBase}/v1/testnet/agent-claims`,
  claimStatus: `${config.faucetBase}/v1/testnet/agent-claims/status`,
  limits: `${config.faucetBase}/limits`,
  offers: `${config.indexer}/api/session-offers`,
  miners: `${config.indexer}/api/miners`,
  channels: (address) =>
    `${config.explorer}/api/compute-channels?agent=${encodeURIComponent(address)}&limit=100&include-closed=true`,
  vouchers: (address) =>
    `${config.explorer}/api/accounts/${encodeURIComponent(address)}/vouchers`,
};

export const farmSettings = {
  maxEscrow: numberEnv('MAX_ESCROW', 9),
  minBalance: numberEnv('MIN_BALANCE', 0.7),
  balanceReserve: numberEnv('BALANCE_RESERVE', 0.15),
  maxTokens: numberEnv('MAX_TOKENS', 128),
  prompt: env('PROMPT', 'Summarize Merkle proofs in two sentences.'),
  claimGapMs: seconds('CLAIM_GAP', 180),
  dailyWaitMs: hours('DAILY_WAIT_HOURS', 24),
  spendAttempts: numberEnv('SPEND_ATTEMPTS', 20),
  spendIntervalMs: seconds('SPEND_INTERVAL', 30),
  offerMinGapMs: seconds('OFFER_MIN_GAP', 15),
  maxFeeMultiplier: numberEnv('MAX_FEE_MULTIPLIER', 50),
  sessionTimeoutMs: seconds('SESSION_TIMEOUT', 540),
  refundBeforeSpend: env('REFUND_BEFORE_SPEND', '1') !== '0',
  refundIntervalMs: seconds('REFUND_INTERVAL', 120),
  minerFailureCooldownMs: seconds('MINER_FAILURE_COOLDOWN', 7200),
  minerMaxCooldownMs: seconds('MINER_MAX_COOLDOWN', 43200),
};
