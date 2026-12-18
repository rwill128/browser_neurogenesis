// Philox4x32-10, Salmon et al., SC11. Integer constants and reference vectors
// https://github.com/DEShawResearch/random123/tree/main
// Callers supply all address words and the output buffer. This integer
// transform has no hidden state, lifetime or shared random cursor.
const WORD = 4294967296;

// Subtract the exact low word before rounding. Even near 2^64 the binary64
// product error is only about 2^-22 of a high word. Unlike plain truncation
// this also works when the product rounds up across a word boundary.
function high(a, b, low) {
  return Math.round(((a >>> 0) * b - (low >>> 0)) / WORD) | 0;
}

export function philox4x32(a, b, c, d, k, l, out) {
  for (let i = 0; i < 10; i++) {
    const x = Math.imul(a, 0xd2511f53);
    const y = Math.imul(c, 0xcd9e8d57);
    const nextA = high(c, 0xcd9e8d57, y) ^ b ^ k;
    c = high(a, 0xd2511f53, x) ^ d ^ l;
    a = nextA;
    b = y;
    d = x;
    k = (k + 0x9e3779b9) | 0;
    l = (l + 0xbb67ae85) | 0;
  }
  out[0] = a;
  out[1] = b;
  out[2] = c;
  out[3] = d;
}
