const LOGIN_ORIGIN = 'https://auth.openai.com';
const LOGIN_PATHS = new Set(['/oauth/authorize', '/codex/device']);
const LOGIN_QUERY_KEYS = new Set([
  'response_type',
  'client_id',
  'redirect_uri',
  'code_challenge',
  'code_challenge_method',
  'state',
  'scope',
  'id_token_add_organizations',
  'codex_cli_simplified_flow',
  'originator',
  'prompt',
]);
const HTTPS_URL = /https:\/\/[^\s<>"']+/g;

// Returns the first native ChatGPT login URL in the text. Any other URL is ignored.
export function loginUrl(text: string): string | undefined {
  for (const [candidate] of text.matchAll(HTTPS_URL)) {
    const url = URL.parse(candidate);
    if (url && isNativeLoginUrl(url)) return url.href;
  }
}

function isNativeLoginUrl(url: URL): boolean {
  return (
    url.origin === LOGIN_ORIGIN &&
    !url.username &&
    !url.password &&
    !url.hash &&
    LOGIN_PATHS.has(url.pathname) &&
    [...url.searchParams.keys()].every((key) => LOGIN_QUERY_KEYS.has(key))
  );
}
