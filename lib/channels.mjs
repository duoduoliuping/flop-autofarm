import { endpoints } from './config.mjs';
import { getApi } from './chain.mjs';
import { sleep } from './log.mjs';

function stateIsOpen(state) {
  if (typeof state === 'string') return state.toLowerCase() === 'open';
  if (state && typeof state === 'object') {
    return 'open' in state || String(state.type ?? state.kind ?? '').toLowerCase() === 'open';
  }
  return false;
}

async function getOpenChannelIds(address) {
  const response = await fetch(endpoints.channels(address), {
    signal: AbortSignal.timeout(20000),
  });
  if (!response.ok) throw new Error(`indexer HTTP ${response.status}`);
  const json = await response.json();
  return (json.data ?? [])
    .filter((channel) => String(channel.state ?? channel.status ?? '').toLowerCase() === 'open')
    .map((channel) => channel.channelId);
}

export async function inspectOpenChannels(address) {
  const ids = await getOpenChannelIds(address);
  const api = await getApi();
  const header = await api.rpc.chain.getHeader();
  const now = header.number.toNumber();
  const rows = [];

  for (const id of ids) {
    const record = await api.query.computeChannel.channels(id);
    if (record.isNone) continue;
    const channel = record.unwrap();
    if (!stateIsOpen(channel.state.toJSON())) continue;
    const deadline =
      Number(channel.openedAt.toString()) + Number(channel.sla.maxDuration.toString());
    rows.push({
      id,
      escrow: Number(channel.escrow.toString()) / 1e18,
      deadline,
      now,
      refundable: now >= deadline,
    });
  }
  return rows;
}

export async function refundExpiredChannels({
  pair,
  address,
  logger,
  dryRun = false,
  waitMs = 15000,
}) {
  const rows = await inspectOpenChannels(address);
  let refunded = 0;
  let pending = 0;

  for (const row of rows) {
    const shortId = row.id.slice(0, 18);
    if (!row.refundable) {
      logger(`channel ${shortId}: ${row.escrow} FLOP, ${row.deadline - row.now} blocks until refundable`);
      pending++;
      continue;
    }
    if (dryRun) {
      logger(`[dry-run] would refund ${shortId} (${row.escrow} FLOP)`);
      continue;
    }

    try {
      const api = await getApi();
      const signed = await api.tx.computeChannel.timeout(row.id).signAsync(pair);
      const hash = await api.rpc.author.submitExtrinsic(signed);
      logger(`REFUNDED ${row.escrow} FLOP from ${shortId} tx ${hash.toString()}`);
      refunded++;
      await sleep(waitMs);
    } catch (error) {
      logger(`refund failed ${shortId}: ${String(error?.message ?? error).slice(0, 160)}`);
      pending++;
    }
  }

  return { refunded, pending, total: rows.length, rows };
}
