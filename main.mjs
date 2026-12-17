import { readFileSync, writeFileSync, readdirSync } from 'node:fs';

// Bulk IBAN checksum validator. One answer line per input line:
// '<CC> VALID', '<CC> INVALID', or 'XX INVALID' when the first two
// non-space characters are not both ASCII letters.
//
// Speed notes. The whole input is scanned once as bytes. The first four
// characters (country letters + check digits) are held aside as `head`;
// the body is folded into a running remainder r. Appending a digit
// multiplies the number by 10, appending a letter multiplies it by 100,
// and 100 mod 97 is 3, so a letter step is r = r * 3 + value. Spaces
// multiply by 1. Two bytes at a time go through a table that packs the
// pair's reduced multiplier, its character count, and its value mod 97,
// so r stays congruent to the body number mod 97 while growing slowly
// enough that the % 97 reduction rarely runs. The rotated IBAN number is
// body * 10^6 + head, and 10^6 mod 97 is 27, hence the final check
// (r * 27 + head) % 97 === 1. No country list is consulted: any two
// letters, any check digits, length 15 to 34. main.ts only imports this
// file, so Node's type stripping never has to chew through the solver.

const table = new Int32Array(65536);
{
  // Multiplier mod 97, value, and character count for every byte that
  // may appear in a body: space, digits, letters either case.
  const byte = new Uint8Array(63);
  const mul = new Uint8Array(63);
  const val = new Uint8Array(63);
  const cnt = new Uint8Array(63);
  byte[0] = 32;
  mul[0] = 1;
  let k = 1;
  for (let d = 0; d < 10; d++, k++) {
    byte[k] = 48 + d; mul[k] = 10; val[k] = d; cnt[k] = 1;
  }
  for (let l = 0; l < 26; l++) {
    byte[k] = 65 + l; mul[k] = 3; val[k] = 10 + l; cnt[k] = 1; k++;
    byte[k] = 97 + l; mul[k] = 3; val[k] = 10 + l; cnt[k] = 1; k++;
  }
  for (let a = 0; a < 63; a++) {
    for (let b = 0; b < 63; b++) {
      table[(byte[a] << 8) | byte[b]] =
        (((mul[a] * mul[b]) % 97) << 14) | ((cnt[a] + cnt[b]) << 12) | ((val[a] * mul[b] + val[b]) % 97);
    }
  }
}

let outLength = 0;

function solve(buf) {
  const n = buf.length;
  // At most one 11-byte answer per input byte (an empty line), so this
  // never needs to grow. Only the written pages are touched.
  const out = Buffer.allocUnsafe(n * 11 + 64);
  let i = 0;
  let o = 0;
  while (i < n) {
    let cc0 = 88; // 'X'
    let cc1 = 88;
    let valid = 0;
    let headOk = 0;
    let head = 0;
    let ended = 0;
    if (i + 4 <= n) {
      const b0 = buf[i], b1 = buf[i + 1], b2 = buf[i + 2], b3 = buf[i + 3];
      if ((b0 | 32) >= 97 && (b0 | 32) <= 122 && (b1 | 32) >= 97 && (b1 | 32) <= 122 &&
          b2 >= 48 && b2 <= 57 && b3 >= 48 && b3 <= 57) {
        headOk = 1;
        cc0 = b0 & 223;
        cc1 = b1 & 223;
        head = ((cc0 - 55) * 100 + (cc1 - 55)) * 100 + (b2 - 48) * 10 + (b3 - 48);
        i += 4;
      }
    }
    if (!headOk) {
      // Spaces in the head, a short line, or junk: gather the first
      // four non-space characters one by one.
      let c0 = 0, c1 = 0, c2 = 0, c3 = 0, got = 0;
      while (got < 4) {
        if (i >= n) { ended = 1; break; }
        const c = buf[i];
        if (c === 10) { i++; ended = 1; break; }
        i++;
        if (c === 32) continue;
        if (got === 0) c0 = c;
        else if (got === 1) c1 = c;
        else if (got === 2) c2 = c;
        else c3 = c;
        got++;
      }
      if (got >= 2 && (c0 | 32) >= 97 && (c0 | 32) <= 122 && (c1 | 32) >= 97 && (c1 | 32) <= 122) {
        cc0 = c0 & 223;
        cc1 = c1 & 223;
        if (got === 4 && c2 >= 48 && c2 <= 57 && c3 >= 48 && c3 <= 57) {
          headOk = 1;
          head = ((cc0 - 55) * 100 + (cc1 - 55)) * 100 + (c2 - 48) * 10 + (c3 - 48);
        }
      }
    }
    if (headOk) {
      let count = 4;
      let r = 0;
      let bad = 0;
      while (i + 1 < n) {
        const code = table[(buf[i] << 8) | buf[i + 1]];
        if (!code) break;
        r = r * (code >> 14) + (code & 4095);
        count += (code >> 12) & 3;
        i += 2;
        // r was at most 35,000,000 and the pair multiplier at most 30,
        // so r stays under 2^30 here; reduce before it can grow past.
        if (r > 35000000) r %= 97;
        if (count > 34) { bad = 1; break; }
      }
      if (bad) {
        const j = buf.indexOf(10, i);
        i = j < 0 ? n : j + 1;
      } else {
        // Tail: the pair table stops at a newline, a stray character,
        // or the last lone character of the line.
        for (;;) {
          if (i >= n) break;
          const c = buf[i++];
          if (c === 10) break;
          if (c === 32) continue;
          if (c >= 48 && c <= 57) { r = r * 10 + c - 48; count++; }
          else if ((c | 32) >= 97 && (c | 32) <= 122) { r = r * 3 + ((c & 223) - 55); count++; }
          else {
            bad = 1;
            const j = buf.indexOf(10, i);
            i = j < 0 ? n : j + 1;
            break;
          }
          if (r > 35000000) r %= 97;
        }
      }
      valid = !bad && count >= 15 && count <= 34 && (r * 27 + head) % 97 === 1 ? 1 : 0;
    } else if (!ended) {
      const j = buf.indexOf(10, i);
      i = j < 0 ? n : j + 1;
    }
    out[o] = cc0;
    out[o + 1] = cc1;
    if (valid) {
      out[o + 2] = 32; out[o + 3] = 86; out[o + 4] = 65; out[o + 5] = 76;
      out[o + 6] = 73; out[o + 7] = 68; out[o + 8] = 10;
      o += 9;
    } else {
      out[o + 2] = 32; out[o + 3] = 73; out[o + 4] = 78; out[o + 5] = 86;
      out[o + 6] = 65; out[o + 7] = 76; out[o + 8] = 73; out[o + 9] = 68;
      out[o + 10] = 10;
      o += 11;
    }
  }
  outLength = o;
  return out;
}

// Graded runs mount /input and /output. The local process driver passes
// its scratch directories through the environment instead.
const inputDir = process.env.MAKEFUN_INPUT_DIR || '/input';
const outputDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';
let name;
try {
  name = readdirSync(inputDir)[0];
} catch {
  name = undefined;
}
if (name) {
  const out = solve(readFileSync(inputDir + '/' + name));
  writeFileSync(outputDir + '/' + name.replace(/\.in$/, '.out'), out.subarray(0, outLength));
} else {
  // Local sample runs: read stdin, write stdout.
  const out = solve(readFileSync(0));
  writeFileSync(1, out.subarray(0, outLength));
}
