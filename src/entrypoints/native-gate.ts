import { runNativeGate } from '../lib/adaptors/codex/native-gate.ts';

if (import.meta.main) runNativeGate(process.argv.slice(2));
