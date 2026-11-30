/** The first 64 bits of SHA-256, as 16 hex digits: enough to tell snapshots and settings apart. */
export async function digest64(text: string): Promise<string> {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(hash).slice(0, 8)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}
