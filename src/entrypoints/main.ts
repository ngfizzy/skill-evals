#!/usr/bin/env -S bun --no-env-file --no-install
import { runCli } from '../cli/index.ts';

async function main(): Promise<void> {
  process.exitCode = await runCli(process.argv.slice(2));
}

await main();
