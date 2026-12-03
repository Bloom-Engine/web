/**
 * Right-to-left text: the Unicode bidirectional algorithm, cut down to what a page's text needs.
 *
 * A paragraph's characters get embedding levels (even: left to right, odd: right to left) from
 * the paragraph's direction (CSS `direction`) and their own: Hebrew and Arabic letters are right
 * to left, other letters left to right, digits a left-to-right number, and spaces and punctuation
 * take the direction around them (UAX #9's W and N rules, without explicit embeddings or
 * isolates). layout.ts splits the text where the level changes, breaks lines as usual, then
 * reorders each line's pieces with `visualOrder` (rule L2). Bloom shapes each right-to-left
 * piece (the engine's text_shaping.rs), so the letters of a piece stay in logical order here.
 */

/** Right-to-left strong characters: Hebrew, Arabic and the scripts between (Syriac, Thaana,
 * NKo, ...), and their presentation forms. */
export function isRtlChar(cp: number): boolean {
  return (cp >= 0x0590 && cp <= 0x08ff) || (cp >= 0xfb1d && cp <= 0xfdff) || (cp >= 0xfe70 && cp <= 0xfefc) ||
    (cp >= 0x10800 && cp <= 0x10fff) || (cp >= 0x1e800 && cp <= 0x1efff);
}

/** Whether a text needs the bidi pass: it has a right-to-left character. */
export function hasRtl(t: string): boolean {
  for (const ch of t) if (isRtlChar(ch.codePointAt(0) ?? 0)) return true;
  return false;
}

type Cls = "L" | "R" | "N" | "NSM";
const digit = (cp: number): boolean => (cp >= 0x30 && cp <= 0x39) || (cp >= 0x660 && cp <= 0x669) || (cp >= 0x6f0 && cp <= 0x6f9);

/** Combining marks outside the RTL blocks (those inside count as right to left, the same result). */
const mark = (cp: number): boolean => (cp >= 0x300 && cp <= 0x36f) || (cp >= 0x1ab0 && cp <= 0x1aff) || (cp >= 0x1dc0 && cp <= 0x1dff) ||
  (cp >= 0x20d0 && cp <= 0x20ff) || (cp >= 0xfe20 && cp <= 0xfe2f);
/** Spaces, punctuation and symbols (by block; no Unicode property regexes, which Perry may lack). */
const neutral = (cp: number): boolean => cp <= 0x2f || (cp >= 0x3a && cp <= 0x40) || (cp >= 0x5b && cp <= 0x60) || (cp >= 0x7b && cp <= 0xbf) ||
  cp === 0xd7 || cp === 0xf7 || (cp >= 0x2000 && cp <= 0x2bff) || (cp >= 0x3000 && cp <= 0x303f) || (cp >= 0xfe30 && cp <= 0xfe4f) ||
  (cp >= 0xff00 && cp <= 0xff0f) || (cp >= 0xff1a && cp <= 0xff20) || cp === 0x60c || cp >= 0x1f000;

function cls(cp: number): Cls | "EN" {
  // Arabic-Indic digits are inside the Arabic block: numbers first
  if (digit(cp)) return "EN";
  if (cp === 0x60c) return "N";   // the Arabic comma separates like a comma
  if (isRtlChar(cp)) return "R";
  if (mark(cp)) return "NSM";
  return neutral(cp) ? "N" : "L";
}

/**
 * The embedding level of each code point of `chars` (a paragraph's text, one string per code
 * point), in a paragraph of level `para` (0 or 1).
 */
export function levels(chars: string[], para: 0 | 1): number[] {
  const n = chars.length;
  const c: (Cls | "EN")[] = chars.map((ch) => cls(ch.codePointAt(0) ?? 0));
  // W1: a mark takes the class of the character before it
  for (let i = 0; i < n; i++) if (c[i] === "NSM") c[i] = i > 0 ? (c[i - 1] as Cls | "EN") : (para === 1 ? "R" : "L");
  // separators between two digits ("1,5", "12.30") are part of the number (W4); so are a hyphen
  // or dash between them, so a range ("4–6") reads 4–6, not 6–4 as the strict algorithm has it
  for (let i = 1; i < n - 1; i++) {
    if (c[i] === "N" && c[i - 1] === "EN" && c[i + 1] === "EN" && ".,:/-\u2013".includes(chars[i] as string)) c[i] = "EN";
  }
  // N1/N2: a run of neutrals between two of the same direction takes it, else the paragraph's;
  // numbers count as right to left for this
  const strong = (k: Cls | "EN"): "L" | "R" | null => k === "L" ? "L" : k === "R" || k === "EN" ? "R" : null;
  // arrays built whole, not new Array(n) filled by index (Perry reads those back as undefined)
  const dir: ("L" | "R")[] = chars.map((): "L" | "R" => "L");
  for (let i = 0; i < n; i++) {
    const s = strong(c[i] as Cls | "EN");
    if (s !== null) { dir[i] = s; continue; }
    let j = i;
    while (j < n && strong(c[j] as Cls | "EN") === null) j++;
    let before: "L" | "R" = para === 1 ? "R" : "L";
    for (let k = i - 1; k >= 0; k--) { const s2 = strong(c[k] as Cls | "EN"); if (s2 !== null) { before = s2; break; } }
    const after: "L" | "R" = j < n ? (strong(c[j] as Cls | "EN") as "L" | "R") : (para === 1 ? "R" : "L");
    const d = before === after ? before : (para === 1 ? "R" : "L");
    for (let k = i; k < j; k++) dir[k] = d;
    i = j - 1;
  }
  // I1/I2: the levels
  const out: number[] = chars.map(() => 0);
  for (let i = 0; i < n; i++) {
    const k = c[i];
    if (k === "EN") {
      // a number after left-to-right text stays at the paragraph's level in an LTR paragraph
      let prev: "L" | "R" | null = null;
      for (let j = i - 1; j >= 0; j--) { const s = c[j]; if (s === "L" || s === "R") { prev = s; break; } }
      out[i] = para === 0 ? (prev === "R" ? 2 : 0) : 2;
    } else if (dir[i] === "R") out[i] = 1;
    else out[i] = para === 1 ? 2 : 0;
  }
  return out;
}

/** Rule L2: the visual order of a line's items, each with its level (the indices into `lvls`). */
export function visualOrder(lvls: number[]): number[] {
  const order = lvls.map((_, i) => i);
  if (lvls.length === 0) return order;
  const max = Math.max(...lvls);
  let minOdd = Infinity;
  for (const l of lvls) if (l % 2 === 1 && l < minOdd) minOdd = l;
  if (!Number.isFinite(minOdd)) return order;
  for (let level = max; level >= minOdd; level--) {
    for (let i = 0; i < order.length; i++) {
      if ((lvls[order[i] as number] as number) < level) continue;
      let j = i;
      while (j < order.length && (lvls[order[j] as number] as number) >= level) j++;
      const rev = order.slice(i, j).reverse();
      order.splice(i, j - i, ...rev);
      i = j;
    }
  }
  return order;
}

const MIRROR: Record<string, string> = { "(": ")", ")": "(", "[": "]", "]": "[", "{": "}", "}": "{", "<": ">", ">": "<", "«": "»", "»": "«", "‹": "›", "›": "‹" };

/**
 * A right-to-left piece without right-to-left letters (punctuation, spaces between RTL words):
 * Bloom draws it left to right without shaping, so it is given in visual order here, brackets
 * mirrored (rule L4). A piece with RTL letters is shaped right to left by Bloom, which does both.
 */
export function rtlNeutralVisual(t: string): string {
  let out = "";
  for (const ch of t) out = (MIRROR[ch] ?? ch) + out;
  return out;
}
