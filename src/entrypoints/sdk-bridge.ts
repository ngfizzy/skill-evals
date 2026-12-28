import { connect } from 'node:net';

import { MAX_OUTPUT } from '../lib/runtime/process/index.ts';
import { MAX_SDK_INPUT, readSdkText } from '../lib/adaptors/codex/sdk-protocol.ts';

if (import.meta.main) {
  try {
    const path = process.env.SKILL_EVALS_BRIDGE_SOCKET;
    if (!path) throw new Error();

    const prompt = await readSdkText(process.stdin, MAX_SDK_INPUT);
    const socket = connect(path);
    socket.write(JSON.stringify({ args: process.argv.slice(2), prompt }) + '\n');

    // The launcher sends the native stream only after verified group shutdown.
    // Read it fully before writing any bytes to the SDK.
    const response = await readSdkText(socket, MAX_OUTPUT);
    if (!response) throw new Error();
    await new Promise<void>((resolve, reject) => {
      process.stdout.write(response, (error) => (error ? reject(error) : resolve()));
    });
  } catch {
    process.exitCode = 2;
  }
}
