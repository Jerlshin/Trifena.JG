import { z } from 'zod';

/**
 * Passphrase protection with the browser's own cryptography. PBKDF2 turns the passphrase into a key
 * slowly on purpose, and AES-GCM both hides the contents and refuses a file that was altered.
 */
const Envelope = z.object({
  format: z.literal('trifena-encrypted-v1'),
  kdf: z.object({
    name: z.literal('PBKDF2'),
    hash: z.literal('SHA-256'),
    iterations: z.number().int().min(100_000).max(5_000_000),
    salt: z.string(),
  }),
  cipher: z.object({ name: z.literal('AES-GCM'), iv: z.string() }),
  data: z.string(),
});
type Envelope = z.infer<typeof Envelope>;
export const minimumPassphrase = 10;
export class WrongPassphrase extends Error {}

function encode(bytes: Uint8Array) {
  let text = '';
  for (let i = 0; i < bytes.length; i += 32_768)
    text += String.fromCharCode(...bytes.subarray(i, i + 32_768));
  return btoa(text);
}
function decode(text: string) {
  return Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
}
async function keyFor(passphrase: string, kdf: Envelope['kdf'], use: KeyUsage) {
  const material = await crypto.subtle.importKey(
    'raw',
    // The same words typed on another keyboard must give the same bytes.
    new TextEncoder().encode(passphrase.normalize('NFKC')),
    'PBKDF2',
    false,
    ['deriveKey'],
  );
  return crypto.subtle.deriveKey(
    { name: kdf.name, hash: kdf.hash, iterations: kdf.iterations, salt: decode(kdf.salt) },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    [use],
  );
}
/** The settings are authenticated too, so nobody can weaken them without breaking the file. */
function header({ format, kdf, cipher }: Omit<Envelope, 'data'>) {
  return new TextEncoder().encode(
    [format, kdf.name, kdf.hash, kdf.iterations, kdf.salt, cipher.name, cipher.iv].join('|'),
  );
}
export async function encryptBackup(plain: string, passphrase: string, iterations = 600_000) {
  if (passphrase.length < minimumPassphrase)
    throw new Error(`Use at least ${minimumPassphrase} characters.`);
  const settings: Omit<Envelope, 'data'> = {
    format: 'trifena-encrypted-v1',
    kdf: {
      name: 'PBKDF2',
      hash: 'SHA-256',
      iterations,
      salt: encode(crypto.getRandomValues(new Uint8Array(16))),
    },
    cipher: { name: 'AES-GCM', iv: encode(crypto.getRandomValues(new Uint8Array(12))) },
  };
  const key = await keyFor(passphrase, settings.kdf, 'encrypt');
  const data = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: decode(settings.cipher.iv), additionalData: header(settings) },
    key,
    new TextEncoder().encode(plain),
  );
  return JSON.stringify({ ...settings, data: encode(new Uint8Array(data)) } satisfies Envelope);
}
export function isEncrypted(text: string) {
  return /^\s*\{\s*"format"\s*:\s*"trifena-encrypted-/.test(text.slice(0, 200));
}
export async function decryptBackup(text: string, passphrase: string) {
  const envelope = Envelope.parse(JSON.parse(text));
  const key = await keyFor(passphrase, envelope.kdf, 'decrypt');
  try {
    const plain = await crypto.subtle.decrypt(
      {
        name: 'AES-GCM',
        iv: decode(envelope.cipher.iv),
        additionalData: header(envelope),
      },
      key,
      decode(envelope.data),
    );
    return new TextDecoder().decode(plain);
  } catch {
    throw new WrongPassphrase('That passphrase does not open this file, or the file was changed.');
  }
}
