// Generate an encrypted sr25519 keystore for the FLOP testnet.
// Usage: set FLOP_PW first, then "npm run keygen" (optional: FLOP_MNEMONIC to import).
import { Keyring } from '@polkadot/keyring';
import { cryptoWaitReady, mnemonicGenerate } from '@polkadot/util-crypto';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { config } from '../lib/config.mjs';
import { getPassword } from '../lib/wallet.mjs';

const force = process.argv.includes('--force');
const out = config.keystore;

if (existsSync(out) && !force) {
  console.error(`Keystore already exists: ${out}`);
  console.error('Refusing to overwrite it. Pass --force only if you have backed it up.');
  process.exit(1);
}

const password = getPassword();
if (password === undefined) {
  console.error('Set FLOP_PW (or create .flop-pw) before generating a keystore.');
  process.exit(1);
}

await cryptoWaitReady();
const keyring = new Keyring({ type: 'sr25519', ss58Format: 42 });
const importedMnemonic = process.env.FLOP_MNEMONIC?.trim();
const mnemonic = importedMnemonic || mnemonicGenerate(12);
const pair = keyring.addFromMnemonic(mnemonic);
const json = pair.toJson(password);

mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, JSON.stringify(json, null, 2), { mode: 0o600 });

console.log(`Keystore written: ${out}`);
console.log(`Address: ${pair.address}`);
console.log('Keep the file and the password private; never commit either of them.');
if (!importedMnemonic) {
  console.log('A new 12-word mnemonic was generated and stored encrypted in the keystore.');
  console.log('Back up the keystore (and its password) before putting funds in the wallet.');
}
