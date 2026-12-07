import type { EncryptedBackupPayload } from '../types';

const PBKDF2_ITERATIONS = 120_000;
const SALT_BYTES = 16;
const IV_BYTES = 12;

function toBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function fromBase64(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function constantTimeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) {
    return false;
  }
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

function getSubtleCrypto(): SubtleCrypto {
  if (typeof crypto === 'undefined' || !crypto.subtle) {
    throw new Error(
      'Web Crypto API is unavailable. Please run VeriTask over HTTPS or localhost.'
    );
  }
  return crypto.subtle;
}

export function generateId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  const random = new Uint8Array(16);
  crypto.getRandomValues(random);
  return Array.from(random, (b) => b.toString(16).padStart(2, '0')).join('');
}

export async function hashPin(
  pin: string,
  existingSaltBase64?: string
): Promise<{ hash: string; salt: string }> {
  const subtle = getSubtleCrypto();
  const saltBytes = existingSaltBase64
    ? fromBase64(existingSaltBase64)
    : crypto.getRandomValues(new Uint8Array(SALT_BYTES));

  const encoder = new TextEncoder();
  const baseKey = await subtle.importKey(
    'raw',
    encoder.encode(pin),
    'PBKDF2',
    false,
    ['deriveBits']
  );

  const derivedBits = await subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: saltBytes as BufferSource,
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    baseKey,
    256
  );

  return {
    hash: toBase64(new Uint8Array(derivedBits)),
    salt: toBase64(saltBytes),
  };
}

export async function verifyPin(
  pin: string,
  storedHash: string,
  storedSalt: string
): Promise<boolean> {
  if (!pin || !storedHash || !storedSalt) {
    return false;
  }
  try {
    const computed = await hashPin(pin, storedSalt);
    return constantTimeEqual(fromBase64(computed.hash), fromBase64(storedHash));
  } catch {
    return false;
  }
}

export async function encryptBackupPayload<T>(
  data: T,
  passphrase: string
): Promise<EncryptedBackupPayload> {
  if (passphrase.trim().length < 4) {
    throw new Error('Encryption passphrase must be at least 4 characters long.');
  }

  const subtle = getSubtleCrypto();
  const saltBytes = crypto.getRandomValues(new Uint8Array(SALT_BYTES));
  const ivBytes = crypto.getRandomValues(new Uint8Array(IV_BYTES));
  const encoder = new TextEncoder();

  const keyMaterial = await subtle.importKey(
    'raw',
    encoder.encode(passphrase),
    'PBKDF2',
    false,
    ['deriveKey']
  );

  const aesKey = await subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: saltBytes as BufferSource,
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt']
  );

  const plaintextBytes = encoder.encode(JSON.stringify(data));
  const encryptedBuffer = await subtle.encrypt(
    { name: 'AES-GCM', iv: ivBytes as BufferSource },
    aesKey,
    plaintextBytes
  );

  return {
    format: 'veritask-backup',
    version: 1,
    encrypted: true,
    exportedAt: new Date().toISOString(),
    algorithm: 'AES-256-GCM',
    kdf: 'PBKDF2-SHA256',
    iterations: PBKDF2_ITERATIONS,
    salt: toBase64(saltBytes),
    iv: toBase64(ivBytes),
    ciphertext: toBase64(new Uint8Array(encryptedBuffer)),
  };
}

export async function decryptBackupPayload<T>(
  envelope: EncryptedBackupPayload,
  passphrase: string
): Promise<T> {
  if (!passphrase) {
    throw new Error('Please enter the passphrase used to encrypt this backup.');
  }

  const subtle = getSubtleCrypto();
  const saltBytes = fromBase64(envelope.salt);
  const ivBytes = fromBase64(envelope.iv);
  const ciphertextBytes = fromBase64(envelope.ciphertext);
  const iterations =
    typeof envelope.iterations === 'number' &&
    envelope.iterations >= 10_000 &&
    envelope.iterations <= 1_000_000
      ? envelope.iterations
      : PBKDF2_ITERATIONS;

  const encoder = new TextEncoder();
  const keyMaterial = await subtle.importKey(
    'raw',
    encoder.encode(passphrase),
    'PBKDF2',
    false,
    ['deriveKey']
  );

  const aesKey = await subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: saltBytes as BufferSource,
      iterations,
      hash: 'SHA-256',
    },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    ['decrypt']
  );

  try {
    const decryptedBuffer = await subtle.decrypt(
      { name: 'AES-GCM', iv: ivBytes as BufferSource },
      aesKey,
      ciphertextBytes as BufferSource
    );
    const decoded = new TextDecoder().decode(decryptedBuffer);
    return JSON.parse(decoded) as T;
  } catch {
    throw new Error(
      'Unable to decrypt backup. Please check your passphrase or ensure the file is intact.'
    );
  }
}
