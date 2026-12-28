export function textOrPlaceholder(
  text: string | undefined,
  placeholder: string,
): { text: string; placeholder?: true } {
  return text === undefined ? { text: placeholder, placeholder: true } : { text };
}
