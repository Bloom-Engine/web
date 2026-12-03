/**
 * Bidi tests: run with `node tests/bidi.test.ts`. Levels and visual order for right-to-left text.
 */
import { hasRtl, levels, rtlNeutralVisual, visualOrder } from "../src/css/bidi.ts";
import { eq, ok, report, test } from "./harness.ts";

/** A paragraph's text in visual order, character by character (what reordering whole lines does). */
function visual(t: string, para: 0 | 1): string {
  const chars = [...t];
  return visualOrder(levels(chars, para)).map((i) => chars[i]).join("");
}

test("right-to-left letters are found", () => {
  ok(hasRtl("שלום"), "Hebrew");
  ok(hasRtl("abc مرحبا"), "Arabic");
  ok(!hasRtl("Hello, Wörld! नमस्ते 日本"), "no RTL");
});

test("left-to-right text keeps level 0 and its order", () => {
  eq(levels([..."ab, cd!"], 0).join(""), "0000000");
  eq(visual("ab, cd!", 0), "ab, cd!");
});

test("a Hebrew sentence reads from the right", () => {
  // logical "אב גד" -> visual "דג בא"
  eq(visual("אב גד", 1), "דג בא");
  // the punctuation at the end goes to the left
  eq(visual("אב!", 1), "!בא");
});

test("numbers stay left to right inside right-to-left text", () => {
  const t = "אב 12 גד";
  eq(levels([...t], 1).join(""), "11122111");
  eq(visual(t, 1), "דג 12 בא");
  // a decimal number is one number
  eq(visual("א 1,5 ב", 1), "ב 1,5 א");
  // an age range stays in order
  eq(visual("א 4–6 ב", 1), "ב 4–6 א");
});

test("English inside a right-to-left paragraph stays in order", () => {
  eq(visual("אב Chesslings גד", 1), "דג Chesslings בא");
});

test("Hebrew inside a left-to-right paragraph is reversed in place", () => {
  eq(visual("hi אב there", 0), "hi בא there");
});

test("neutral right-to-left runs are mirrored and reversed", () => {
  eq(rtlNeutralVisual("(!"), "!)");
});

report("bidi");
