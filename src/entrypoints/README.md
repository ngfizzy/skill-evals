# Executable entry points

Bun builds each `.ts` file directly in this directory into a matching `dist/<name>.js` file.
`main.ts` starts the public CLI. The other files start private subprocesses that can require
specific environment variables, file descriptors or a parent process.

## Adding a subprocess

1. Create a file here with a descriptive lowercase name, such as `report-worker.ts`.
2. Read the process inputs, call the owning module and return its result through the expected stream
   or exit code. Keep domain logic, shared helpers and tests outside this directory.
3. In the parent, use `processEntry('report-worker')` from
   [the process runtime](../lib/runtime/process/entry.ts) to locate the executable in both
   development and packaged installations.

Bun discovers the new file automatically. Run `bun run pack:check` to verify the package contents
and `bun run install:check` to exercise the installed CLI.
