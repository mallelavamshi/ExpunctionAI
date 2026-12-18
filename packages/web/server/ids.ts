/** Ids. Private links and portal sessions come from these, so the random part is cryptographic. */

const ALPHABET = "0123456789abcdefghijklmnopqrstuvwxyz";

/** `n` random base-36 characters (about 5.2 bits each) from the platform's secure generator. */
export function randomChars(n: number): string {
  return Array.from(crypto.getRandomValues(new Uint32Array(n)), (v) => ALPHABET[v % 36]).join("");
}

/** `<prefix>_<time><random>`: sorts roughly by time; the 22 random characters carry over 110 bits. */
export const newId = (prefix: string) => `${prefix}_${Date.now().toString(36)}${randomChars(22)}`;
