/**
 * Tone sandhi: the tone a word is *pronounced* with, as opposed to its
 * citation (dictionary/pinyin) tone. Pure — no Web Audio, no `src/data/`
 * import — so it can be called from the HUD without dragging anything else
 * in.
 *
 * Rules are Taiwan Mandarin's own (docs/tonepairs/taiwan-mandarin-tone-rules.md,
 * Rules A–D), not textbook Mainland sandhi — see CLAUDE.md's "All hanzi is
 * Traditional Mandarin" for why the distinction matters here.
 *
 * Written tones follow TOCFL; anything about SPEECH follows what was spoken
 * (DECISIONS.md, "Written tones follow TOCFL, speech follows the recording").
 * `sandhiTones` answers the HUD's pronunciation clue; `spokenTones` is the
 * key everything measured from a voice is grouped and judged by — the tone
 * accuracy reference, per-combo stats, player tone shapes and the averages.
 * It never feeds a corridor (those are measured from the recording,
 * `src/dev/clipCutMulti.ts`) and never points, combo or hearts.
 */

import { parseWord } from "../record/pinyin.ts";
import type { Tone } from "./gates.ts";
import type { Word } from "./words.ts";

/**
 * A citation tone, or the half-third tone (半三聲) — the low dip with no
 * rise a 3rd tone takes when it is not followed by another 3rd tone. Not a
 * citation tone itself, so it needs its own value rather than reusing `3`.
 */
export type SandhiTone = Tone | 0 | "half3";

/**
 * The subset of `Word` this needs — callers can pass a bare-tone fallback
 * shape too. `tones` is widened to allow a runtime `0` (neutral): `Word.tones`
 * is typed `Tone[]` but a pairs gate's tones can hold a neutral syllable at
 * runtime — see `words.ts`'s `isMulti` and `Game.tsx`'s own cast for the same
 * looseness.
 */
export interface SandhiWord {
  tones: (Word["tones"][number] | 0)[];
  pinyin: Word["pinyin"];
  hanzi: Word["hanzi"];
}

/**
 * The pronounced tone for each syllable of `word`.
 *
 * A single syllable is phrase-final by definition in this game (no connected
 * speech — see CLAUDE.md's "Out of scope"), so an isolated 3rd tone keeps its
 * full dip-rise and every other syllable is returned unchanged.
 *
 * A two-syllable word only ever adjusts its *first* syllable — the second is
 * always word-final, which is exactly the position no sandhi rule here
 * reaches. Checked in this order:
 *
 * 1. 一 (yī) / 不 (bù), Rules C/D — needs both the pinyin stem+citation-tone
 *    match AND the hanzi character itself, since other words share the same
 *    stem+tone (衣/醫 are also `yi1`, 布/步 are also `bu4`) and would
 *    otherwise be mis-adjusted.
 * 2. Otherwise, 3rd-tone sandhi, Rules A/B: `3+3 → 2`, `3+anything else →
 *    half3`.
 * 3. Otherwise unchanged.
 *
 * Known simplification: Rule C's exceptions (standalone counting, ordinals,
 * a reduplicated-verb sandwich, e.g. 看一看) aren't derivable from tone/hanzi
 * alone and are not handled — see the rules doc §Rule C.
 */
export function sandhiTones(word: SandhiWord): SandhiTone[] {
  const tones: SandhiTone[] = [...word.tones];
  if (tones.length !== 2) return tones;

  const [first, second] = tones;
  const yiBu = firstSyllableYiBu(word, second);
  if (yiBu !== null) {
    tones[0] = yiBu;
  } else if (first === 3) {
    tones[0] = second === 3 ? 2 : "half3";
  }
  return tones;
}

/**
 * Applies Rule C (一) / Rule D (不) to the first syllable, if it qualifies.
 * Returns null when it doesn't, so the caller falls through to the 3rd-tone
 * rule.
 */
function firstSyllableYiBu(word: SandhiWord, nextTone: SandhiTone): SandhiTone | null {
  const firstHanzi = [...word.hanzi][0];
  if (firstHanzi !== "一" && firstHanzi !== "不") return null;

  let stem: string;
  let citationTone: number;
  try {
    const syllables = parseWord(word.pinyin);
    if (syllables.length < 1) return null;
    stem = syllables[0].stem;
    citationTone = syllables[0].tone;
  } catch {
    return null;
  }

  if (firstHanzi === "一" && stem === "yi" && citationTone === 1) {
    return nextTone === 4 ? 2 : 4;
  }
  if (firstHanzi === "不" && stem === "bu" && citationTone === 4) {
    return nextTone === 4 ? 2 : 4;
  }
  return null;
}

/**
 * The tones a word was SPOKEN with, as plain tones: a recording's own
 * override (`word.spokenTones`, from `word_clips.spoken_tones` — 和's natural
 * take is hàn) wins; otherwise `sandhiTones`, with the half-third folded back
 * to 3 (still the T3 family for grouping). Neutral (0) is kept.
 */
export function spokenTones(word: SandhiWord & { spokenTones?: Tone[] }): Tone[] {
  if (word.spokenTones && word.spokenTones.length === word.tones.length) return [...word.spokenTones];
  return sandhiTones(word).map((t) => (t === "half3" ? 3 : t)) as Tone[];
}

/**
 * Spoken tones for a run of pinyin syllables with no hanzi (the tone-marks
 * tool). Each syllable is judged with `sandhiTones` against its right
 * neighbour's citation tone, so the same Rules A–D apply; the last syllable
 * is phrase-final and keeps its tone.
 *
 * Pinyin only, so 一/不 are inferred from the syllable: `yi1` is read as 一
 * and `bu4` as 不. Homophones (衣 yi1, 步 bu4) can't be told apart and get
 * the 一/不 rule too. No word boundaries either, so a 3+3+3 run resolves
 * left to right as 2+2+3 (展覽館 zhǎn lǎn guǎn → zhán lán guǎn).
 */
export function phraseSandhiTones(syllables: { stem: string; tone: Tone | 0 }[]): SandhiTone[] {
  return syllables.map((s, i) => {
    const next = syllables[i + 1];
    if (!next) return s.tone;
    const first = s.stem === "yi" && s.tone === 1 ? "一" : s.stem === "bu" && s.tone === 4 ? "不" : "字";
    return sandhiTones({
      tones: [s.tone, next.tone],
      pinyin: `${s.stem}${s.tone || 5} ${next.stem}${next.tone || 5}`,
      hanzi: `${first}字`,
    })[0];
  });
}
