/**
 * Criptografia do bloco de notas privado — roda só no navegador (WebCrypto).
 *
 * - A senha do bloco vira uma chave AES-GCM de 256 bits via PBKDF2-SHA256 (sal aleatório por usuário).
 * - A chave nunca sai do navegador e não é exportável; o servidor recebe apenas o texto cifrado.
 * - O "verificador" (um texto fixo cifrado com a chave) permite saber se a senha digitada está certa
 *   sem guardar a senha nem um hash dela no servidor.
 */

export const KDF_ITERATIONS = 600_000;
const VERIFIER_TEXT = 'firmus-atlas:bloco-de-notas:v1';
const enc = new TextEncoder();
const dec = new TextDecoder();

export function toB64(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
export function fromB64(b64: string): Uint8Array<ArrayBuffer> {
  const s = atob(b64);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

export async function deriveKey(password: string, saltB64: string, iterations: number): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt: fromB64(saltB64), iterations },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

export async function encryptText(key: CryptoKey, text: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, enc.encode(text)));
  const out = new Uint8Array(iv.length + ct.length);
  out.set(iv);
  out.set(ct, iv.length);
  return toB64(out);
}

/** Lança erro se a chave estiver errada ou o conteúdo tiver sido adulterado (AES-GCM autentica). */
export async function decryptText(key: CryptoKey, b64: string): Promise<string> {
  const data = fromB64(b64);
  const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: data.subarray(0, 12) }, key, data.subarray(12));
  return dec.decode(pt);
}

/** Cria sal, chave e verificador para uma senha nova. */
export async function newVault(password: string) {
  const salt = toB64(crypto.getRandomValues(new Uint8Array(16)));
  const key = await deriveKey(password, salt, KDF_ITERATIONS);
  const verifier = await encryptText(key, VERIFIER_TEXT);
  return { key, vault: { salt, iterations: KDF_ITERATIONS, verifier } };
}

/** Devolve a chave se a senha estiver certa; `null` se estiver errada. */
export async function unlockVault(password: string, v: { salt: string; iterations: number; verifier: string }): Promise<CryptoKey | null> {
  const key = await deriveKey(password, v.salt, v.iterations);
  try {
    return (await decryptText(key, v.verifier)) === VERIFIER_TEXT ? key : null;
  } catch {
    return null;
  }
}

export interface NoteContent {
  title: string;
  body: string;
}
export const sealNote = (key: CryptoKey, n: NoteContent) => encryptText(key, JSON.stringify({ title: n.title, body: n.body }));
export async function openNote(key: CryptoKey, ciphertext: string): Promise<NoteContent> {
  const o = JSON.parse(await decryptText(key, ciphertext)) as Partial<NoteContent>;
  return { title: String(o.title ?? ''), body: String(o.body ?? '') };
}
