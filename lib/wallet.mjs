import { Keyring } from '@polkadot/keyring';
import { cryptoWaitReady } from '@polkadot/util-crypto';
import { existsSync, readFileSync } from 'node:fs';
import { config } from './config.mjs';

export function getPassword() {
  if (process.env.FLOP_PW !== undefined) return process.env.FLOP_PW;
  if (existsSync(config.passwordFile)) {
    const password = readFileSync(config.passwordFile, 'utf8').split(/\r?\n/)[0].trim();
    process.env.FLOP_PW = password;
    return password;
  }
  return undefined;
}

let cached;

export function loadWallet() {
  cached ??= (async () => {
    await cryptoWaitReady();
    const keyring = new Keyring({ type: 'sr25519', ss58Format: 42 });
    const mnemonic = process.env.FLOP_MNEMONIC?.trim();

    if (mnemonic) {
      const pair = keyring.addFromMnemonic(mnemonic);
      return { pair, address: pair.address, fromMnemonic: true };
    }

    if (!existsSync(config.keystore)) {
      throw new Error(
        `Keystore not found: ${config.keystore}. Run "npm run keygen" or set FLOP_KEYSTORE.`,
      );
    }

    const pair = keyring.addFromJson(JSON.parse(readFileSync(config.keystore, 'utf8')));
    const password = getPassword();
    if (password === undefined) {
      throw new Error(
        'Keystore password missing. Set FLOP_PW, or create .flop-pw containing the password on its first line.',
      );
    }
    pair.decodePkcs8(password);
    return { pair, address: pair.address, fromMnemonic: false };
  })();

  return cached;
}
