import { ApiPromise, WsProvider } from '@polkadot/api';
import { config } from './config.mjs';

let apiPromise;

export function getApi() {
  apiPromise ??= ApiPromise.create({
    provider: new WsProvider(config.ws, 15000),
    noInitWarn: true,
    metadataHash: 'enabled',
  });
  return apiPromise;
}

export async function closeApi() {
  if (!apiPromise) return;
  try {
    const api = await apiPromise;
    await api.disconnect();
  } catch {
    // already disconnected
  }
  apiPromise = undefined;
}

export async function getBalance(address) {
  const api = await getApi();
  const account = await api.query.system.account(address);
  return Number(account.data.free.toString()) / 1e18;
}

export async function getFeeMultiplier() {
  const api = await getApi();
  const multiplier = await api.query.transactionPayment.nextFeeMultiplier();
  return Number(multiplier.toString()) / 1e18;
}

export async function getTimeoutFee(address) {
  const api = await getApi();
  try {
    const info = await api.tx.computeChannel
      .timeout('0x' + '00'.repeat(32))
      .paymentInfo(address);
    return Number(info.partialFee.toString()) / 1e18;
  } catch {
    return 0.02;
  }
}
