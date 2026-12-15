// The main 24/7 loop: claim -> spend on an inference session -> wait -> repeat.
// It also refunds expired channels before spending and stops spending if a
// previous attempt already committed a channel (protects the wallet from burning fees).
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { config, farmSettings } from '../lib/config.mjs';
import { createLogger, sleep } from '../lib/log.mjs';
import { loadWallet } from '../lib/wallet.mjs';
import { claimFaucet, getLimits, pollReceipt } from '../lib/faucet.mjs';
import { closeApi, getBalance, getFeeMultiplier } from '../lib/chain.mjs';
import { pickOffers } from '../lib/offers.mjs';
import { refundExpiredChannels } from '../lib/channels.mjs';
import { getVouchers } from '../lib/vouchers.mjs';
import { recordMinerFailure, recordMinerSuccess } from '../lib/miner-history.mjs';

const require = createRequire(import.meta.url);
const dryRun = process.argv.includes('--dry-run');
const log = createLogger('farm');
const lockFile = join(config.logDir, 'farm.lock');

function acquireLock() {
  mkdirSync(config.logDir, { recursive: true });
  if (existsSync(lockFile)) {
    const oldPid = Number(readFileSync(lockFile, 'utf8').trim());
    if (oldPid) {
      try {
        process.kill(oldPid, 0);
        console.log(`Already running (pid ${oldPid}).`);
        process.exit(0);
      } catch {
        // stale lock
      }
    }
  }
  writeFileSync(lockFile, String(process.pid));
}

function releaseLock() {
  try {
    if (Number(readFileSync(lockFile, 'utf8').trim()) === process.pid) unlinkSync(lockFile);
  } catch {
    // already gone
  }
}

function resolveCli() {
  try {
    const packagePath = require.resolve('@flop-labs/cli/package.json');
    const pkg = JSON.parse(readFileSync(packagePath, 'utf8'));
    const bin = typeof pkg.bin === 'string' ? pkg.bin : pkg.bin?.flop;
    if (!bin) throw new Error('no flop bin entry');
    return join(dirname(packagePath), bin);
  } catch {
    throw new Error('@flop-labs/cli is not installed. Run "npm install" in the repo root.');
  }
}

function runSession(offer, escrow) {
  return new Promise((resolve) => {
    log(
      `ATTEMPT ${offer.name} escrow=${escrow.toFixed(3)} duration=${offer.duration}` +
        ` minerScore=${Number.isFinite(offer.score) ? offer.score.toFixed(3) : 'n/a'}`,
    );
    const args = [
      '--network',
      'testnet',
      '--rpc-timeout',
      '60000',
      '--keystore',
      config.keystore,
      '--password-env',
      'FLOP_PW',
      'session',
      'run',
      '--via',
      'offer',
      '--indexer',
      config.indexer,
      '--miner',
      offer.miner,
      '--endpoint',
      offer.endpoint,
      '--model',
      offer.model,
      '--max-flop',
      escrow.toFixed(3),
      '--max-duration',
      String(offer.duration),
      '--max-tokens',
      String(farmSettings.maxTokens),
      '--prompt',
      farmSettings.prompt,
      '--json',
    ];

    const child = spawn(process.execPath, [resolveCli(), ...args], {
      stdio: ['ignore', 'pipe', 'pipe'],
      env: {
        ...process.env,
        FLOP_PW: process.env.FLOP_PW ?? '',
        FLOP_INDEXER_URL: config.indexer,
      },
    });

    let output = '';
    let done = false;
    const finish = (why) => {
      if (done) return;
      done = true;
      log(`session end: ${why}`);
      log(output.trim().split('\n').slice(-14).join('\n'));
      resolve(output);
    };

    const timer = setTimeout(() => {
      try {
        child.kill();
      } catch {
        // ignore
      }
      finish('timeout');
    }, farmSettings.sessionTimeoutMs);

    child.stdout.on('data', (data) => {
      output += data.toString();
    });
    child.stderr.on('data', (data) => {
      output += data.toString();
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      finish(`exit ${code}`);
    });
    child.on('error', (error) => {
      clearTimeout(timer);
      finish(`spawn ${error.message}`);
    });
  });
}

async function spendOnce() {
  try {
    if (farmSettings.refundBeforeSpend) {
      try {
        const refund = await refundExpiredChannels({ pair, address, logger: log });
        if (refund.total > 0) {
          log(
            `refund check: open=${refund.total} refunded=${refund.refunded} pending=${refund.pending}`,
          );
        }
        if (refund.pending > 0) {
          log('an open channel is still pending; skip spending until it can be refunded');
          return false;
        }
      } catch (error) {
        log(
          `refund check unavailable, continuing: ${String(error?.message ?? error).slice(0, 120)}`,
        );
      }
    }

    const feeMultiplier = await getFeeMultiplier();
    if (feeMultiplier > farmSettings.maxFeeMultiplier) {
      log(`fee multiplier ${feeMultiplier.toFixed(1)} > ${farmSettings.maxFeeMultiplier}, skip spend`);
      return false;
    }

    for (let attempt = 1; attempt <= farmSettings.spendAttempts; attempt++) {
      const balance = await getBalance(address);
      if (!Number.isFinite(balance) || balance < farmSettings.minBalance) {
        log(`skip spend, balance=${Number.isFinite(balance) ? balance.toFixed(3) : balance}`);
        return false;
      }

      const target = Math.min(farmSettings.maxEscrow, balance - farmSettings.balanceReserve);
      if (target <= 0) {
        log('no spendable balance after reserve');
        return false;
      }

      let offers;
      try {
        offers = await pickOffers(target);
      } catch (error) {
        log(`offer list error: ${String(error?.message ?? error).slice(0, 100)}`);
        await sleep(farmSettings.spendIntervalMs);
        continue;
      }

      if (!offers.length) {
        log(`no affordable fresh offer <= ${target.toFixed(2)} FLOP, waiting`);
        await sleep(farmSettings.spendIntervalMs);
        continue;
      }

      const offer = offers[0];
      const escrow = Math.max(
        offer.minEscrow,
        Math.min(target, balance - farmSettings.balanceReserve),
      );
      const before = balance;
      const output = await runSession(offer, escrow);

      if (/settle_tx|"ok"\s*:\s*true/.test(output)) {
        recordMinerSuccess(offer.miner);
        log(`SPENT ${escrow.toFixed(3)} FLOP on ${offer.name}`);
        try {
          const voucher = await getVouchers(address);
          log(`vouchers ${voucher.total.toFixed(4)} (${voucher.mints} mints)`);
        } catch (error) {
          log(`voucher check unavailable: ${String(error?.message ?? error).slice(0, 120)}`);
        }
        return true;
      }

      const after = await getBalance(address);
      if (Number.isFinite(after) && before - after > 0.5) {
        log(
          `balance dropped ${(before - after).toFixed(3)} FLOP; a channel was probably committed, stop retrying`,
        );
        return false;
      }

      recordMinerFailure(offer.miner, 'session did not settle');
      await sleep(farmSettings.offerMinGapMs);
    }

    log('spend gave up this round');
    return false;
  } catch (error) {
    log(`spend error: ${String(error?.message ?? error).slice(0, 160)}`);
    return false;
  }
}

acquireLock();
process.on('exit', releaseLock);
process.on('SIGINT', () => {
  releaseLock();
  process.exit(130);
});
process.on('unhandledRejection', (error) =>
  log(`UNHANDLED ${String(error?.message ?? error).slice(0, 200)}`),
);
process.on('uncaughtException', (error) =>
  log(`UNCAUGHT ${String(error?.message ?? error).slice(0, 200)}`),
);

const { pair, address, fromMnemonic } = await loadWallet();
log(`farm start ${address} keystore=${fromMnemonic ? 'mnemonic' : config.keystore}`);

if (dryRun) {
  log(
    `settings: maxEscrow=${farmSettings.maxEscrow} minBalance=${farmSettings.minBalance} ` +
      `claimGap=${farmSettings.claimGapMs / 1000}s feeMultiplierCap=${farmSettings.maxFeeMultiplier}`,
  );
  try {
    const balance = await getBalance(address);
    const multiplier = await getFeeMultiplier();
    const offers = await pickOffers(Math.min(farmSettings.maxEscrow, balance));
    log(
      `dry-run: balance=${balance.toFixed(3)} multiplier=${multiplier.toFixed(2)} affordableOffers=${offers.length}`,
    );
    if (offers[0]) {
      log(
        `dry-run: cheapest offer ${offers[0].name} minEscrow=${offers[0].minEscrow} model=${offers[0].model}`,
      );
    }
  } catch (error) {
    log(`dry-run warning: ${String(error?.message ?? error).slice(0, 160)}`);
  }
  await closeApi();
  process.exit(0);
}

if (fromMnemonic) {
  log('farm needs an encrypted keystore for the official CLI. Set FLOP_KEYSTORE and unset FLOP_MNEMONIC.');
  process.exit(1);
}

let nextClaimAt = 0;
let lastClaimTry = 0;
let idleTicks = 0;

while (true) {
  try {
    if (Date.now() < nextClaimAt) {
      await sleep(Math.min(60000, nextClaimAt - Date.now()));
      continue;
    }

    let pendingGrants = 999;
    try {
      const limits = await getLimits();
      pendingGrants = limits.faucet?.pendingGrants ?? 999;
    } catch {
      // keep going; the claim response is the source of truth
    }

    if (Date.now() - lastClaimTry < farmSettings.claimGapMs) {
      await sleep(10000);
      if (++idleTicks % 6 === 0) {
        const wait = Math.round(
          (farmSettings.claimGapMs - (Date.now() - lastClaimTry)) / 1000,
        );
        log(`waiting for next claim slot (${wait}s)`);
      }
      continue;
    }

    lastClaimTry = Date.now();
    log(`attempting claim, pending=${pendingGrants}`);
    const result = await claimFaucet(pair);

    if (result.status === 200) {
      log(`CLAIMED ${result.body.slice(0, 170)}`);
      await sleep(20000);
      await spendOnce();
      nextClaimAt = Date.now() + farmSettings.dailyWaitMs + 120000;
      log(`next claim window ${new Date(nextClaimAt).toISOString()}`);
      continue;
    }

    if (result.status === 202) {
      const receipt = result.json?.receipt;
      log(`claim queued ${receipt ? receipt.slice(0, 16) + '...' : ''}`);
      if (receipt) {
        const polled = await pollReceipt(receipt, {
          tries: 20,
          intervalMs: Math.max(3, result.retryAfter || 5) * 1000,
          onPoll: (i, status, body) => log(`poll ${i} ${status} ${body.slice(0, 100)}`),
        });
        if (polled.ok) {
          log('CLAIMED async');
          await sleep(20000);
          await spendOnce();
          nextClaimAt = Date.now() + farmSettings.dailyWaitMs + 120000;
          log(`next claim window ${new Date(nextClaimAt).toISOString()}`);
          continue;
        }
      }
      continue;
    }

    if (result.status === 429) {
      const wait =
        Number.isFinite(result.retryAfter) && result.retryAfter > 0
          ? Math.min(result.retryAfter, 3600)
          : 1800;
      log(`rate limited, sleep ${wait}s`);
      await sleep(wait * 1000);
      continue;
    }

    if (/agent_daily_cap/.test(result.body) || result.json?.reason === 'agent_daily_cap') {
      const eligibleAt = result.json?.details?.nextEligibleAt;
      nextClaimAt = eligibleAt ? new Date(eligibleAt).getTime() : Date.now() + 3600 * 1000;
      log(`daily cap, next eligible ${new Date(nextClaimAt).toISOString()}`);
      continue;
    }

    log(`claim ${result.status} ${(result.body || result.error || '').slice(0, 120)}`);
  } catch (error) {
    log(`loop error ${String(error?.message ?? error).slice(0, 160)}`);
  }

  for (let i = 0; i < 2; i++) {
    await sleep(60000);
    log('alive, waiting next round');
  }
}
