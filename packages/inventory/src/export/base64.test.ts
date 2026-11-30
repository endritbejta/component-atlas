import { describe, expect, it } from 'vitest';
import { toBase64 } from './base64';

// ASCII only: this package has no TextEncoder (no DOM, no Node types).
const bytes = (text: string) => Uint8Array.from(text, (char) => char.charCodeAt(0));

describe('toBase64', () => {
  it('encodes the RFC 4648 test vectors, padding included', () => {
    expect(['', 'f', 'fo', 'foo', 'foob', 'fooba', 'foobar'].map((text) => toBase64(bytes(text)))).toEqual([
      '',
      'Zg==',
      'Zm8=',
      'Zm9v',
      'Zm9vYg==',
      'Zm9vYmE=',
      'Zm9vYmFy',
    ]);
  });

  it('uses the whole alphabet, + and / included, and encodes long inputs whole', () => {
    expect(toBase64(new Uint8Array([0xfb, 0xff, 0xbf]))).toBe('+/+/');
    expect(toBase64(new Uint8Array([0, 0x10, 0x83]))).toBe('ABCD');
    const long = new Uint8Array(10_000).map((_, index) => index % 256);
    const encoded = toBase64(long);
    expect(encoded).toHaveLength(Math.ceil(10_000 / 3) * 4);
    expect(encoded.startsWith('AAECAwQFBgcICQoL')).toBe(true);
  });
});
