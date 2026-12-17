# Fastest Bulk IBAN Checksum Validator in Node

[![make.fun](https://make.fun/badge/u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9.svg)](https://make.fun/bounty/u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9)
[![rank](https://make.fun/badge/u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9/dankurniaone/u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9/rank.svg)](https://make.fun/bounty/u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9)
[![reward](https://make.fun/badge/u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9/dankurniaone/u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9/reward.svg)](https://make.fun/bounty/u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9)

Entry for the [make.fun bounty](https://make.fun/bounty/u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9). `main.ts` is a
one-line import of `main.mjs`, which reads the single file in `/input` and
writes one answer per line to `/output`: `<CC> VALID`, `<CC> INVALID`, or
`XX INVALID` when the first two non-space characters are not both ASCII
letters. Run it locally with a pipe and it reads stdin instead:

```sh
printf 'GB82 WEST 1234 5698 7654 32\nDE89 3704 0044 0532 0130 01\n12345\n' | node main.ts
# GB VALID
# DE INVALID
# XX INVALID
```

## How it works

The input is scanned once as bytes. The first four characters (country
letters and check digits) are set aside as `head`, and the body is folded
into a running remainder. Appending a digit multiplies the number by 10.
Appending a letter multiplies it by 100, and 100 mod 97 is 3, so a letter
step is just `r = r * 3 + value`. Spaces multiply by 1.

Two bytes at a time go through a 64K table that packs each pair's reduced
multiplier, character count, and value mod 97. The remainder stays
congruent to the body number mod 97 while growing slowly, so the actual
`% 97` reduction rarely runs. The rotated IBAN number is
`body * 10^6 + head`, and 10^6 mod 97 is 27, which gives the final check
`(r * 27 + head) % 97 === 1`.

There is no country list. Any two letters count, check digits 00 and 99
count, and the length just has to land between 15 and 34. Lines that fail
early, junk characters, overlong bodies, get skipped with a native
`indexOf` to the next newline. Answers are written as bytes into a
preallocated buffer, no string building per line.

A few choices came out of profiling one-shot runs, since each graded run
is a fresh process. The solver lives in `main.mjs` so Node's type
stripping only sees the one-line `main.ts`. Range checks use plain
comparisons instead of the `>>> 0` unsigned trick, which kept deopting
the JIT. The pair loop is bounds-checked so it never reads past the end
of the buffer.

## Numbers

On this machine, Node 24, practice example (95,189 lines, 2.7 MB):

- warm `solve()` alone: about 12 ms
- whole process via `main.mjs`: about 121 ms median, against about
  126 ms for a reference-style byte loop that reduces mod 97 whenever the
  running value passes 10^7, and about 345 ms for a string-and-BigInt
  version
- whole process via `main.ts`: about 171 ms median. The gap is Node
  loading its type stripper, which every entry pays.

Correctness was checked against the three public examples, six synthetic
100k-line mixes (letter-heavy, spaced and lower-case layouts, XX-heavy,
overlong lines, mostly valid, odd characters), and 60,000 fuzzed lines
compared with a Python oracle. All matched byte for byte.

MIT licensed, see `LICENSE`.
