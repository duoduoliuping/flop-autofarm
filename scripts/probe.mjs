// Print wallet, balance, fee and open-channel information.
// Usage: npm run probe -- [--json]
import { createLogger } from '../lib/log.mjs';
import { loadWallet } from '../lib/wallet.mjs';
import { closeApi, getBalance, getFeeMultiplier, getTimeoutFee } from '../lib/chain.mjs';
import { inspectOpenChannels } from '../lib/channels.mjs';
import { getLimits } from '../lib/faucet.mjs';
import { getVouchers } from '../lib/vouchers.mjs';

const jsonMode = process.argv.includes('--json');
const log = createLogger('probe');
const { address } = await loadWallet();

const result = {
  address,
  balance: null,
  timeoutFee: null,
  feeMultiplier: null,
  faucet: null,
  openChannels: [],
  vouchers: null,
};

try {
  result.balance = await getBalance(address);
  result.timeoutFee = await getTimeoutFee(address);
  result.feeMultiplier = await getFeeMultiplier();
} catch (error) {
  log(`chain error: ${String(error?.message ?? error).slice(0, 160)}`);
}

try {
  const limits = await getLimits();
  result.faucet = {
    status: limits.faucet?.status ?? null,
    balanceFlop: limits.faucet?.balanceFlop ?? null,
    pendingGrants: limits.faucet?.pendingGrants ?? null,
  };
} catch (error) {
  log(`faucet error: ${String(error?.message ?? error).slice(0, 160)}`);
}

try {
  result.openChannels = await inspectOpenChannels(address);
} catch (error) {
  log(`channel error: ${String(error?.message ?? error).slice(0, 160)}`);
}

try {
  const voucher = await getVouchers(address);
  result.vouchers = {
    total: voucher.total,
    mints: voucher.mints,
    streams: voucher.streams.length,
  };
} catch (error) {
  log(`voucher error: ${String(error?.message ?? error).slice(0, 160)}`);
}

if (jsonMode) {
  console.log(JSON.stringify(result, null, 2));
} else {
  console.log(`address        : ${address}`);
  console.log(
    `FLOP balance   : ${result.balance === null ? 'unavailable' : result.balance.toFixed(6)}`,
  );
  console.log(
    `timeout fee    : ${result.timeoutFee === null ? 'unavailable' : result.timeoutFee.toFixed(6)} FLOP`,
  );
  console.log(
    `fee multiplier : ${result.feeMultiplier === null ? 'unavailable' : result.feeMultiplier.toFixed(2) + 'x'}`,
  );
  console.log(
    `faucet         : ${result.faucet ? `${result.faucet.status} (balance ${result.faucet.balanceFlop}, pending ${result.faucet.pendingGrants})` : 'unavailable'}`,
  );
  console.log(
    `vouchers       : ${result.vouchers ? `${result.vouchers.total.toFixed(4)} (${result.vouchers.mints} mints, ${result.vouchers.streams} streams)` : 'unavailable'}`,
  );
  console.log(`open channels  : ${result.openChannels.length}`);
  for (const channel of result.openChannels) {
    console.log(
      `  ${channel.id}  ${channel.escrow.toFixed(4)} FLOP  ${channel.refundable ? 'refundable' : `${channel.deadline - channel.now} blocks left`}`,
    );
  }
}

await closeApi();
