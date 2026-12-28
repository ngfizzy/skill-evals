export async function readBoundedText(
  input: AsyncIterable<Buffer | string>,
  maximum: number,
  limitError: () => Error,
): Promise<string> {
  const decoder = new TextDecoder('utf-8', { fatal: true });
  const parts: string[] = [];
  let bytes = 0;

  for await (const chunk of input) {
    const buffer = typeof chunk === 'string' ? Buffer.from(chunk) : chunk;
    bytes += buffer.length;
    if (bytes > maximum) throw limitError();
    parts.push(decoder.decode(buffer, { stream: true }));
  }

  parts.push(decoder.decode());
  return parts.join('');
}
