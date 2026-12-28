import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import http from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { z } from 'zod';

import { CodexAgent } from '../src/evaluation/runtime/codex-agent.ts';
import { packagedCodexExecutable } from '../src/lib/adaptors/codex/packaged.ts';
import { seedEvaluationLogin, syntheticAuthEnvironment } from '../tests/helpers/evaluation-auth.ts';

// Only the audit wrapper can select this localhost provider. The actual adapters use their
// production environment, launch, policy and teardown paths with a disposable synthetic login.
const hostMarker = 'HOST_CONTEXT_MUST_NOT_REACH_MODEL';
const promptMarker = 'SYNTHETIC_ISOLATION_AUDIT_PROMPT';

interface AuditRequest {
  model: string;
  effort: string | undefined;
  tools: unknown[];
  promptMarker: boolean;
  hostMarker: boolean;
  injectedContext: string[];
  structured: boolean;
}

const requests: AuditRequest[] = [];
const messageSchema = z.object({ content: z.array(z.unknown()) });
const textPartSchema = z.object({ text: z.string() });
const requestSchema = z.object({
  model: z.string(),
  reasoning: z.object({ effort: z.string().optional() }).nullish(),
  tools: z.array(z.unknown()).nullish(),
  input: z.unknown(),
  text: z.object({ format: z.object({ type: z.string() }).nullish() }).nullish(),
});
const server = http.createServer((request, response) => {
  void handleAuditRequest(request, response);
});

async function handleAuditRequest(
  request: http.IncomingMessage,
  response: http.ServerResponse,
): Promise<void> {
  try {
    const chunks: Buffer[] = [];
    let size = 0;
    for await (const chunk of request) {
      assert.ok(Buffer.isBuffer(chunk));
      size += chunk.length;
      if (size > 2_097_152) throw new Error('Audit request exceeded bound');
      chunks.push(chunk);
    }

    const raw = Buffer.concat(chunks).toString();
    if (!raw) {
      response.writeHead(200, { 'Content-Type': 'application/json' });
      response.end(JSON.stringify({ models: [] }));
      return;
    }

    const body: unknown = JSON.parse(raw);
    if (request.url === '/v1/responses') {
      const data = requestSchema.parse(body);
      requests.push({
        model: data.model,
        effort: data.reasoning?.effort,
        tools: data.tools ?? [],
        promptMarker: raw.includes(promptMarker),
        hostMarker: raw.includes(hostMarker),
        injectedContext: contextBlocks(data.input),
        structured: data.text?.format?.type === 'json_schema',
      });
    }

    response.writeHead(400, { 'Content-Type': 'application/json' });
    response.end(
      JSON.stringify({
        error: { message: 'Synthetic isolation audit complete', type: 'invalid_request_error' },
      }),
    );
  } catch {
    response.writeHead(400);
    response.end();
  }
}

const callerDirectory = process.cwd();
const directory = await mkdtemp(join(tmpdir(), 'skill-evals-tool-audit-'));
try {
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  assert.ok(address && typeof address === 'object');

  const normal = join(directory, 'normal-codex');
  await mkdir(join(normal, 'skills', 'seed'), { recursive: true });
  for (const file of ['AGENTS.md', 'AGENTS.override.md', 'skills/seed/SKILL.md'])
    await writeFile(join(normal, file), hostMarker);
  await writeFile(
    join(normal, 'config.toml'),
    `developer_instructions = "${hostMarker}"\n[mcp_servers.seed]\ncommand = "/usr/bin/false"\n`,
  );
  await mkdir(join(normal, 'memories'), { recursive: true });
  await writeFile(join(normal, 'memories', 'MEMORY.md'), hostMarker);
  await writeFile(join(directory, 'AGENTS.md'), hostMarker);

  await seedEvaluationLogin(directory);
  Object.assign(process.env, syntheticAuthEnvironment(directory), {
    OPENAI_API_KEY: hostMarker,
    OPENAI_BASE_URL: 'http://127.0.0.1:1/unexpected',
    CODEX_API_KEY: hostMarker,
  });

  const executable = join(directory, 'audit-native');
  const native = quote(packagedCodexExecutable());
  const config = [
    'model_provider="audit"',
    'model_providers.audit.name="Synthetic Audit"',
    `model_providers.audit.base_url="http://127.0.0.1:${address.port}/v1"`,
    'model_providers.audit.wire_api="responses"',
    'model_providers.audit.requires_openai_auth=false',
    'model_providers.audit.request_max_retries=0',
    'model_providers.audit.stream_max_retries=0',
  ]
    .map((value) => '-c ' + quote(value))
    .join(' ');

  await writeFile(
    executable,
    `#!/bin/sh
if [ "$1" = exec ] && [ "$2" = --strict-config ]; then
  shift
  export CODEX_REFRESH_TOKEN_URL_OVERRIDE=http://127.0.0.1:${address.port}/oauth/token
  exec ${native} exec ${config} "$@"
fi
exec ${native} "$@"
`,
    { mode: 0o700 },
  );

  process.chdir(directory);
  for (const adapter of ['cli', 'sdk'] as const) {
    const agent = new CodexAgent(executable, 20, adapter);
    await agent.preflight();
    for (const effort of ['high', 'medium'] as const) {
      const before = requests.length;
      // The mock intentionally rejects the request after inspecting its shape.
      await assert.rejects(
        agent.call(promptMarker, {
          model: 'gpt-6.1-sol',
          effort,
          ...(effort === 'medium' && {
            schema: {
              type: 'object',
              properties: { ok: { type: 'boolean' } },
              required: ['ok'],
              additionalProperties: false,
            },
          }),
        }),
      );
      assert.equal(requests.length, before + 1, `${adapter}: expected one captured model request`);
      assert.deepEqual(requests.at(-1), {
        model: 'gpt-6.1-sol',
        effort,
        tools: [],
        promptMarker: true,
        hostMarker: false,
        injectedContext: [],
        structured: effort === 'medium',
      });
    }

    console.log(
      `${adapter}: pinned native requests preserved effort/schema and excluded tools and host context (localhost mock).`,
    );
  }
} finally {
  process.chdir(callerDirectory);
  if (server.listening) {
    server.closeAllConnections();
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
  }
  await rm(directory, { recursive: true, force: true });
}

function quote(value: string): string {
  return "'" + value.replaceAll("'", "'\"'\"'") + "'";
}

function contextBlocks(input: unknown): string[] {
  if (!Array.isArray(input)) return [];
  const tags = new Set<string>();
  for (const item of input as unknown[]) {
    const message = messageSchema.safeParse(item);
    if (!message.success) continue;
    for (const part of message.data.content) {
      const parsed = textPartSchema.safeParse(part);
      if (!parsed.success) continue;
      const tag =
        /^\s*<(environment_context|collaboration_mode|skills_instructions|apps_instructions)>/u.exec(
          parsed.data.text,
        )?.[1];
      if (tag) tags.add(tag);
    }
  }
  return [...tags];
}
