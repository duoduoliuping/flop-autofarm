import { config, endpoints } from './config.mjs';
import { loadMinerHistory, scoreOffer } from './miner-history.mjs';

async function fetchJson(url, timeoutMs = 20000) {
  const response = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
  if (!response.ok) throw new Error(`${url} HTTP ${response.status}`);
  return response.json();
}

export async function getBlockNumber() {
  const response = await fetch(config.rpc, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'chain_getHeader', params: [] }),
    signal: AbortSignal.timeout(15000),
  });
  const json = await response.json();
  if (!json.result?.number) throw new Error('chain_getHeader failed');
  return parseInt(json.result.number, 16);
}

export async function pickOffers(maxEscrow) {
  const [offers, miners, block] = await Promise.all([
    fetchJson(`${endpoints.offers}?limit=200`),
    fetchJson(endpoints.miners),
    getBlockNumber(),
  ]);

  const byMiner = new Map((miners.data ?? []).map((miner) => [miner.miner, miner]));

  const history = loadMinerHistory();
  const now = Date.now();

  return (offers.data ?? [])
    .map((item) => {
      const offer = item.offer;
      const miner = offer ? byMiner.get(offer.miner) : undefined;
      if (!offer || !miner) return null;
      if (miner.ready === false || miner.gasPaused) return null;
      if ((miner.capacity_free_slots ?? 0) <= 0) return null;
      if (item.routable === false || item.capacity_fits === false) return null;

      const minEscrow = Number(offer.minEscrow) / 1e18;
      const expiry = Number(offer.expiry);
      if (!Number.isFinite(minEscrow) || minEscrow > maxEscrow) return null;
      if (!Number.isFinite(expiry) || expiry <= block + 60) return null;

      const endpoint = item.endpoint ?? miner.endpoint;
      const model = item.model_slug ?? miner.model;
      if (!endpoint || !model) return null;

      return {
        name: miner.name,
        miner: offer.miner,
        endpoint,
        model,
        minEscrow,
        expiry,
        duration: Number(miner.maxDurationSeconds ?? offer.maxDuration ?? 1200),
      };
    })
    .filter(Boolean)
    .map((offer) => scoreOffer(offer, history, now))
    .filter((offer) => !offer.cooling)
    .sort((a, b) => a.score - b.score || a.minEscrow - b.minEscrow || b.expiry - a.expiry);
}
