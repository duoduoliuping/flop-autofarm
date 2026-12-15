// Local miner success/failure history. This is intentionally per-installation:
// it starts empty for new users and learns from the miners this install has used.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { config, farmSettings } from './config.mjs';

const DEFAULT_RECORD = {
  successes: 0,
  failures: 0,
  consecutiveFailures: 0,
  lastFailureAt: 0,
  lastSuccessAt: 0,
};

function historyFile() {
  return join(config.logDir, 'miner-history.json');
}

export function loadMinerHistory() {
  const file = historyFile();
  if (!existsSync(file)) return { miners: {} };
  try {
    const parsed = JSON.parse(readFileSync(file, 'utf8'));
    if (parsed && typeof parsed.miners === 'object' && parsed.miners !== null) return parsed;
  } catch {
    // corrupt or half-written history: start clean rather than blocking the loop
  }
  return { miners: {} };
}

function saveMinerHistory(history) {
  try {
    mkdirSync(config.logDir, { recursive: true });
    writeFileSync(historyFile(), JSON.stringify(history, null, 2));
  } catch {
    // history is an optimization, never a reason to stop the farm
  }
}

function recordFor(history, miner) {
  return { ...DEFAULT_RECORD, ...(history.miners[miner] ?? {}) };
}

export function recordMinerSuccess(miner) {
  const history = loadMinerHistory();
  const record = recordFor(history, miner);
  record.successes += 1;
  record.consecutiveFailures = 0;
  record.lastSuccessAt = Date.now();
  history.miners[miner] = record;
  saveMinerHistory(history);
}

export function recordMinerFailure(miner, reason = '') {
  const history = loadMinerHistory();
  const record = recordFor(history, miner);
  record.failures += 1;
  record.consecutiveFailures += 1;
  record.lastFailureAt = Date.now();
  record.lastFailure = String(reason).slice(0, 200);
  history.miners[miner] = record;
  saveMinerHistory(history);
}

export function scoreOffer(offer, history, now = Date.now()) {
  const record = recordFor(history, offer.miner);
  const consecutive = Number(record.consecutiveFailures ?? 0);
  const lastFailureAt = Number(record.lastFailureAt ?? 0);
  let cooldownMs = 0;

  if (consecutive > 0) {
    cooldownMs = Math.min(
      farmSettings.minerFailureCooldownMs * 2 ** Math.min(consecutive - 1, 10),
      farmSettings.minerMaxCooldownMs,
    );
  }

  const cooldownUntil = lastFailureAt + cooldownMs;
  const failurePenalty = Math.min(0.5, consecutive * 0.05);
  const successBonus = Math.min(0.05, Number(record.successes ?? 0) * 0.01);

  return {
    ...offer,
    record,
    score: offer.minEscrow + failurePenalty - successBonus,
    cooling: now < cooldownUntil,
    cooldownUntil,
  };
}
