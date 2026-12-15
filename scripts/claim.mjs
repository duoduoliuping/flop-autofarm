// Request FLOP from the testnet faucet, optionally watching until the faucet opens.
// Usage: npm run claim -- [--async] [--watch] [--minutes 90] [--dry-run]
import { createLogger, sleep } from '../lib/log.mjs';
import { loadWallet } from '../lib/wallet.mjs';
import { claimFaucet, getLimits, pollReceipt } from '../lib/faucet.mjs';

const args = process.argv.slice(2);
const dryRun = args.includes('--dry-run');
const useAsync = args.includes('--async');
const watch = args.includes('--watch');
const minutesIndex = args.indexOf('--minutes');
const minutes = Number(
  minutesIndex >= 0 ? args[minutesIndex + 1] : process.env.CLAIM_WATCH_MINUTES ?? 90,
);

const log = createLogger('claim');
const { pair, address } = await loadWallet();
log(`address ${address}`);

if (dryRun) {
  log('dry-run: wallet loaded, no faucet request sent');
  process.exit(0);
}

async function attemptOnce() {
  const result = await claimFaucet(pair, { asyncLane: useAsync });
  const shortBody = (result.body || result.error || '').slice(0, 180);

  if (result.status === 200) {
    log(`CLAIMED ${shortBody}`);
    return { claimed: true, result };
  }

  if (result.status === 202) {
    const receipt = result.json?.receipt;
    log(`queued ${receipt ? receipt.slice(0, 16) + '...' : ''}`);
    if (receipt) {
      const polled = await pollReceipt(receipt, {
        tries: 20,
        intervalMs: Math.max(3, result.retryAfter || 5) * 1000,
        onPoll: (i, status, body) => log(`poll ${i} ${status} ${body.slice(0, 120)}`),
      });
      if (polled.ok) {
        log('CLAIMED');
        return { claimed: true, result };
      }
      log(`not claimed: ${polled.reason}`);
    }
    return { claimed: false, result };
  }

  log(`HTTP ${result.status} ${shortBody}`);
  return { claimed: false, result };
}

if (!watch) {
  const { claimed } = await attemptOnce();
  process.exit(claimed ? 0 : 2);
}

const deadline = Date.now() + minutes * 60 * 1000;
let cycle = 0;

while (Date.now() < deadline) {
  cycle++;
  let limits = null;
  try {
    limits = await getLimits();
  } catch (error) {
    log(`limits error ${String(error?.message ?? error).slice(0, 100)}`);
  }

  const status = limits?.faucet?.status;
  if (cycle % 10 === 0 || status === 'open') {
    log(
      `cycle ${cycle} status=${status} balance=${limits?.faucet?.balanceFlop} pending=${limits?.faucet?.pendingGrants}`,
    );
  }
  if (status !== 'open') {
    await sleep(15000);
    continue;
  }

  for (let i = 1; i <= 6 && Date.now() < deadline; i++) {
    const { claimed, result } = await attemptOnce();
    if (claimed) process.exit(0);
    if (result.status === 429) {
      const wait = Math.min(Math.max(result.retryAfter || 60, 30), 900);
      log(`rate limited, sleep ${wait}s`);
      await sleep(wait * 1000);
      break;
    }
    await sleep(Math.max(22, result.retryAfter || 25) * 1000);
  }
}

log('watch finished without a claim');
process.exit(2);
