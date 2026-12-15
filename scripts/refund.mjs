// Refund expired compute channels. Use --watch to keep checking.
// Usage: npm run refund -- [--watch] [--dry-run]
import { createLogger, sleep } from '../lib/log.mjs';
import { loadWallet } from '../lib/wallet.mjs';
import { closeApi } from '../lib/chain.mjs';
import { refundExpiredChannels } from '../lib/channels.mjs';
import { farmSettings } from '../lib/config.mjs';

const args = process.argv.slice(2);
const watch = args.includes('--watch');
const dryRun = args.includes('--dry-run');
const log = createLogger('refund');
const { pair, address } = await loadWallet();
log(`wallet ${address}`);

let exitCode = 0;

do {
  try {
    const summary = await refundExpiredChannels({ pair, address, logger: log, dryRun });
    if (summary.total === 0) log('no open channels');
    else log(`open=${summary.total} refunded=${summary.refunded} pending=${summary.pending}`);

    if (!watch) break;
    if (!dryRun && summary.total === 0) break;
  } catch (error) {
    log(`refund error: ${String(error?.message ?? error).slice(0, 160)}`);
    exitCode = 1;
    if (!watch) break;
  }

  if (watch) await sleep(farmSettings.refundIntervalMs);
} while (watch);

await closeApi();
process.exit(exitCode);
