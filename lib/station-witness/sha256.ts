/**
 * SHA-256 of a UTF-8 string, hex, synchronously (FIPS 180-4). The live counter needs it every
 * second to name a station's state row as StationLinkController::witness() names it:
 * substr(hash('sha256', stateId.'|'.managerId), 0, 26). WebCrypto's digest is async only.
 * Tested against node:crypto (sha256.test.ts).
 */

const HEX = 16;
const fromHex = (words: string) => words.split(" ").map((w) => parseInt(w, HEX) >>> 0);

/** The round constants (FIPS 180-4 §4.2.2). */
const K = fromHex(
  "428a2f98 71374491 b5c0fbcf e9b5dba5 3956c25b 59f111f1 923f82a4 ab1c5ed5 d807aa98 12835b01 243185be 550c7dc3 72be5d74 80deb1fe " +
    "9bdc06a7 c19bf174 e49b69c1 efbe4786 0fc19dc6 240ca1cc 2de92c6f 4a7484aa 5cb0a9dc 76f988da 983e5152 a831c66d b00327c8 bf597fc7 " +
    "c6e00bf3 d5a79147 06ca6351 14292967 27b70a85 2e1b2138 4d2c6dfc 53380d13 650a7354 766a0abb 81c2c92e 92722c85 a2bfe8a1 a81a664b " +
    "c24b8b70 c76c51a3 d192e819 d6990624 f40e3585 106aa070 19a4c116 1e376c08 2748774c 34b0bcb5 391c0cb3 4ed8aa4a 5b9cca4f 682e6ff3 " +
    "748f82ee 78a5636f 84c87814 8cc70208 90befffa a4506ceb bef9a3f7 c67178f2",
);
/** The initial hash value (FIPS 180-4 §5.3.3). */
const H0 = fromHex("6a09e667 bb67ae85 3c6ef372 a54ff53a 510e527f 9b05688c 1f83d9ab 5be0cd19");

const WORD_BITS = 32;
const WORD_BYTES = 4;
const BLOCK_WORDS = 16;
const BLOCK_BYTES = BLOCK_WORDS * WORD_BYTES;
const SCHEDULE_WORDS = 64;
const LENGTH_BYTES = 8;
const PAD_BYTE = 0x80;
const BITS_PER_BYTE = 8;
const TWO_32 = 0x1_0000_0000;
const WORD_HEX = 8;
type Triple = readonly [number, number, number];
const DECIMAL = 10;
const triple = (spec: string) => spec.split(" ").map((n) => parseInt(n, DECIMAL)) as unknown as Triple;
/** Rotation / shift amounts, by function (FIPS 180-4 §4.1.2). */
const SIG0 = triple("7 18 3");
const SIG1 = triple("17 19 10");
const SUM0 = triple("2 13 22");
const SUM1 = triple("6 11 25");
/** Message schedule offsets: w[t-2], w[t-7], w[t-15], w[t-16]. */
const [BACK_2, BACK_7, BACK_15, BACK_16] = "2 7 15 16".split(" ").map((n) => parseInt(n, DECIMAL));

const rotr = (x: number, n: number) => (x >>> n) | (x << (WORD_BITS - n));
const add = (...xs: number[]) => xs.reduce((s, x) => (s + x) >>> 0, 0);
const sig = (x: number, [a, b, c]: Triple) => rotr(x, a) ^ rotr(x, b) ^ (x >>> c);
const sum = (x: number, [a, b, c]: Triple) => rotr(x, a) ^ rotr(x, b) ^ rotr(x, c);

function schedule(view: DataView, off: number): number[] {
  const w = Array.from({ length: BLOCK_WORDS }, (_, i) => view.getUint32(off + i * WORD_BYTES));
  Array.from({ length: SCHEDULE_WORDS - BLOCK_WORDS }).forEach((_, k) => {
    const t = k + BLOCK_WORDS;
    w.push(add(w[t - BACK_16], sig(w[t - BACK_15], SIG0), w[t - BACK_7], sig(w[t - BACK_2], SIG1)));
  });
  return w;
}

function compress(h: number[], w: number[]): number[] {
  const out = w.reduce((v, wt, t) => {
    const [a, b, c, d, e, f, g, hh] = v;
    const t1 = add(hh, sum(e, SUM1), (e & f) ^ (~e & g), K[t], wt);
    const t2 = add(sum(a, SUM0), (a & b) ^ (a & c) ^ (b & c));
    return [add(t1, t2), a, b, c, add(d, t1), e, f, g];
  }, h);
  return h.map((x, i) => add(x, out[i]));
}

export function sha256Hex(text: string): string {
  const data = new TextEncoder().encode(text);
  const padded = new Uint8Array(Math.ceil((data.length + 1 + LENGTH_BYTES) / BLOCK_BYTES) * BLOCK_BYTES);
  padded.set(data);
  padded[data.length] = PAD_BYTE;
  const view = new DataView(padded.buffer);
  const bits = data.length * BITS_PER_BYTE;
  view.setUint32(padded.length - LENGTH_BYTES, Math.floor(bits / TWO_32));
  view.setUint32(padded.length - WORD_BYTES, bits >>> 0);
  const blocks = Array.from({ length: padded.length / BLOCK_BYTES }, (_, i) => i * BLOCK_BYTES);
  const h = blocks.reduce((acc, off) => compress(acc, schedule(view, off)), H0);
  return h.map((v) => v.toString(HEX).padStart(WORD_HEX, "0")).join("");
}
