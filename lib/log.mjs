import { appendFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { config } from './config.mjs';

export function createLogger(name) {
  const file = join(config.logDir, `${name}.log`);
  let dirReady = false;

  return (message) => {
    const line = `${new Date().toISOString()} ${message}`;
    if (!dirReady) {
      try {
        mkdirSync(config.logDir, { recursive: true });
        dirReady = true;
      } catch {
        // logging must never crash the bot
      }
    }
    try {
      appendFileSync(file, line + '\n');
    } catch {
      // ignore write errors
    }
    console.log(line);
  };
}

export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
