import { config, endpoints } from './config.mjs';
import { sleep } from './log.mjs';

export async function claimFaucet(pair, { asyncLane = false, timeoutMs = 30000 } = {}) {
  const nonce = String(Date.now());
  const message = `flop-faucet-agent/v1|${config.genesis}|${pair.address}|${nonce}`;
  const signature = '0x' + Buffer.from(pair.sign(message)).toString('hex');
  const payload = { address: pair.address, nonce, signature };
  if (asyncLane) payload.async = true;

  try {
    const response = await fetch(endpoints.claim, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(timeoutMs),
    });
    const body = await response.text();
    let json = null;
    try {
      json = JSON.parse(body);
    } catch {
      // faucet occasionally answers with an HTML page
    }
    return {
      status: response.status,
      body,
      json,
      retryAfter: Number(response.headers.get('retry-after')) || 0,
    };
  } catch (error) {
    return { status: 0, body: '', json: null, retryAfter: 0, error: error?.name ?? String(error) };
  }
}

export async function pollReceipt(receipt, { tries = 15, intervalMs = 4000, onPoll } = {}) {
  for (let i = 1; i <= tries; i++) {
    await sleep(intervalMs);
    try {
      const response = await fetch(endpoints.claimStatus, {
        headers: { authorization: `Bearer ${receipt}` },
        signal: AbortSignal.timeout(20000),
      });
      const body = await response.text();
      onPoll?.(i, response.status, body);
      if (response.status === 502) return { ok: false, reason: 'transfer_failed', body };
      if (response.ok && /"(included|finalized)"/.test(body)) return { ok: true, body };
    } catch (error) {
      onPoll?.(i, 0, error?.name ?? String(error));
    }
  }
  return { ok: false, reason: 'pending', body: '' };
}

export async function getLimits() {
  const response = await fetch(endpoints.limits, {
    cache: 'no-store',
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) throw new Error(`limits HTTP ${response.status}`);
  return response.json();
}
