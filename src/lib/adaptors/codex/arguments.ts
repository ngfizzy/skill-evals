export function codexArguments(
  model: string,
  effort?: string,
  response?: string,
  schema?: string,
): string[] {
  if (!effort || !['low', 'medium', 'high', 'xhigh'].includes(effort))
    throw new Error('Invalid reasoning effort');

  const args = [
    'exec',
    '--strict-config',
    '--ignore-user-config',
    '--ignore-rules',
    '--ephemeral',
    '--sandbox',
    'read-only',
    '--skip-git-repo-check',
    '--color',
    'never',
    '--json',
    '--model',
    model,
    '--enable',
    'skip_host_skill_discovery',
  ];

  if (response) args.push('--output-last-message', response);
  if (schema) args.push('--output-schema', schema);

  const config = [
    'suppress_unstable_features_warning=true',
    'approval_policy="never"',
    'project_doc_max_bytes=0',
    'web_search="disabled"',
    'mcp_servers={}',
    'cli_auth_credentials_store="file"',
    'forced_login_method="chatgpt"',
    'include_environment_context=false',
    'include_environment_context_time=false',
    'include_apps_instructions=false',
    'skills.include_instructions=false',
    'skills.bundled.enabled=false',
    'include_collaboration_mode_instructions=false',
    `model_reasoning_effort=${JSON.stringify(effort)}`,
    'developer_instructions="This is an isolated response evaluation. Do not use tools, access files, or take external actions. Use only the supplied context."',
  ];

  for (const value of config) args.push('-c', value);
  for (const feature of DISABLED_FEATURES) args.push('--disable', feature);

  return args;
}

export const DISABLED_FEATURES = [
  'shell_tool',
  'apps',
  'plugins',
  'hooks',
  'memories',
  'multi_agent',
  'browser_use',
  'computer_use',
  'image_generation',
  'view_image',
  'sleep_tool',
  'workspace_dependencies',
  'skill_search',
  'artifact',
  'code_mode',
  'goals',
  'default_mode_request_user_input',
];

export const REQUIRED_FLAGS = [
  '--strict-config',
  '--ignore-user-config',
  '--ignore-rules',
  '--ephemeral',
  '--output-schema',
  '--output-last-message',
  '--json',
];
