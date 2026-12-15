// Read Agent Voucher balances from the FLOPScan indexer.
import { endpoints } from './config.mjs';
import { sleep } from './log.mjs';

function summarize(payload) {
  const streams = Array.isArray(payload.streams) ? payload.streams : [];
  let totalUnits = 0n;
  let mints = 0;

  for (const stream of streams) {
    try {
      totalUnits += BigInt(stream.totalUnits ?? '0');
    } catch {
      // ignore malformed stream values and keep the rest
    }
    mints += Number(stream.mints ?? 0);
  }

  return {
    totalUnits: totalUnits.toString(),
    total: Number(totalUnits) / 1e18,
    mints,
    streams,
  };
}

export async function getVouchers(address, { tries = 3, retryMs = 5000 } = {}) {
  let lastError;

  for (let attempt = 1; attempt <= tries; attempt++) {
    try {
      const response = await fetch(endpoints.vouchers(address), {
        signal: AbortSignal.timeout(20000),
      });
      if (!response.ok) throw new Error(`explorer HTTP ${response.status}`);
      return summarize(await response.json());
    } catch (error) {
      lastError = error;
      if (attempt < tries) await sleep(retryMs);
    }
  }

  throw lastError;
}
