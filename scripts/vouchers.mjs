// Query FLOP Agent Vouchers. Read-only; works with your wallet or --address.
// Usage: npm run vouchers -- [--json] [--address <ss58>]
import { createLogger } from '../lib/log.mjs';
import { loadWallet } from '../lib/wallet.mjs';
import { getVouchers } from '../lib/vouchers.mjs';

const args = process.argv.slice(2);
const jsonMode = args.includes('--json');
const addressIndex = args.indexOf('--address');
let address = addressIndex >= 0 ? args[addressIndex + 1] : undefined;
const log = createLogger('vouchers');

if (!address) {
  const wallet = await loadWallet();
  address = wallet.address;
}

try {
  const result = await getVouchers(address);

  if (jsonMode) {
    console.log(
      JSON.stringify(
        {
          address,
          total: result.total,
          totalUnits: result.totalUnits,
          mints: result.mints,
          streams: result.streams,
        },
        null,
        2,
      ),
    );
  } else {
    log(`vouchers ${result.total.toFixed(4)} (${result.mints} mints) for ${address}`);
    for (const stream of result.streams) {
      const units = Number(stream.totalUnits ?? 0) / 1e18;
      log(
        `  ${stream.source ?? 'stream'} ${stream.instrument ?? ''} ${units.toFixed(4)} (${stream.mints ?? 0} mints)`,
      );
    }
  }
} catch (error) {
  const message = `voucher query failed: ${String(error?.message ?? error).slice(0, 200)}`;
  if (jsonMode) console.error(message);
  else log(message);
  process.exit(1);
}
