const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

/**
 * Standard base64 (RFC 4648 §4, padded). Written out because this package
 * has neither the DOM's `btoa` nor Node's Buffer, and `btoa` would need the
 * bytes as a binary string first anyway.
 */
export function toBase64(bytes: Uint8Array): string {
  const chunks: string[] = [];
  let line = '';
  for (let at = 0; at < bytes.length; at += 3) {
    const a = bytes[at] ?? 0;
    const b = bytes[at + 1] ?? 0;
    const c = bytes[at + 2] ?? 0;
    const left = bytes.length - at;
    line +=
      char(a >> 2) +
      char(((a & 0x03) << 4) | (b >> 4)) +
      (left > 1 ? char(((b & 0x0f) << 2) | (c >> 6)) : '=') +
      (left > 2 ? char(c & 0x3f) : '=');
    // Joining once per few kilobytes keeps a 100 KB image from building a long chain of string concatenations.
    if (line.length >= 4096) {
      chunks.push(line);
      line = '';
    }
  }
  chunks.push(line);
  return chunks.join('');
}

const char = (sextet: number): string => ALPHABET.charAt(sextet);
