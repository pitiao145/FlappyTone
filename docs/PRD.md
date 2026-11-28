# PRD — the flying game

**Scope of this file:** the spec of FlappyTone's flying game (`/app`, the voice-controlled bird). It is one expression of the product, not the whole product. The product vision is at the top of `CLAUDE.md`; other games and tools (TONEder at `/tools/tone-test`, the site tools) and the system around them (accounts, backend, clip pipeline, analytics) are in `docs/ARCHITECTURE.md`.

**Status:** Living spec, tracks the shipped codebase. Historical v1 spec (with
its full amendment trail) is archived at `docs/_archive/PRD-v0.1-annotated.md`
— read it if you want the reasoning behind a decision; this file states
current behavior only. Design rationale that isn't part of the spec itself
lives in `docs/DECISIONS.md`.

## 1. One-liner

**Product vision:** FlappyTone makes Mandarin tones less boring, abstract and hard, and turns hearing, recognising and pronouncing them into play. The flying game below is one expression of that.

**The flying game:**
A browser game where your voice is the controller: you steer a bird through corridors shaped like Mandarin tone marks by producing the matching tone. Your pitch contour *is* the flight path.

## 2. Why this design

The four Mandarin tone marks (ˉ ˊ ˇ ˋ) are literally pitch-contour diagrams. The obstacle and the lesson are the same object: the gap you fly through is the shape of the tone you have to make.

1. **Pitch drives the bird continuously, frame by frame** — not "classify the tone, then move the bird." Classification requires the syllable to finish, which would make the game feel broken.
2. **Slot-based gates, not endless free-flight.** Each gate is one syllable, sized to that word's own recorded length.
3. **v1 verifies pitch contour, and now also a standalone tone-shape classifier — never a syllable.** No ASR, no ML model download, fully client-side. Framed honestly as a tone contour trainer.

## 3. Not built yet in the flying game (current state, not limits)

- Speech recognition / syllable verification (ASR)
- Tone sandhi as an explicit, taught concept; connected speech past two syllables; sentences
- Native/mobile app build
- A listening mode inside the flying game. TONEder is a separate listening game: a public page (`/tools/tone-test`) and its own `/app` tab (brief 20), with no link to scoring or stats.

Each of these can be proposed and built. Two-syllable words ("tone pairs") shipped as the `pairs` mode and the `wordMix` setting (§8). Accounts, tiers, the leaderboard, the server-owned stats and the payment flow are in `docs/ARCHITECTURE.md` ("Accounts, tiers and the leaderboard").

## 4. Platform & stack

Stack, deploy targets and backend: `docs/ARCHITECTURE.md` ("Stack"). Pitch detection is a custom band-limited McLeod Pitch Method (`src/pitch/mpm.ts`); `pitchy` is a listed dependency but unused in source.

**Layout:** 9:16 portrait canvas, max-width 420px, centred, dark neutral backdrop filling the rest of the viewport.

## 5. Core mechanic

### 5.1 Pitch → screen position

All mapping is in semitones, never raw Hz:

```
semitones = 12 * log2(f0 / f0Center)
```

The tone space is **asymmetric**: an upward half and a downward half,
measured independently. (The old reason, "the talk median sits near the bottom
of the range", is false for Jane: her talk median is near the middle of her
range, brief 40. The halves differ because the top and bottom anchors are two
different tones, below.)

**Two foundations exist; production runs the old one** (`tuning().playerRulerV2`
false; the Lab's "Old / New foundation" switch, brief 48, flips it in dev):
- *Old:* `f0Center` = the talk median; halves from the calibration flight (§5.4).
- *New, "one ruler" (briefs 43–45):* one rule for Jane and the player. Chao 3 =
  the middle (median of voiced tone frames, creak left out), chao 5 = the
  first-tone height (p90 of first-tone frames), chao 1 = the third-tone low
  (p10 of third-tone frames). Same `semitonesToChao`, no per-tone stretch.
  Jane: middle 197.4 Hz, up 5.75 st, down 7.25 st. The player's grid starts
  from calibration and keeps learning in play (§5.4).

```
half = semitones >= 0 ? rangeUp : rangeDown
chao = clamp(3 + (semitones / half) * 2, 1, 5)
```

`rangeUp` is bounded to **[2, 10]** semitones (`RANGE_UP_SEMITONES_MIN`/`RANGE_SEMITONES_MAX`), `rangeDown` to **[2, 10]** (`RANGE_DOWN_SEMITONES_MIN`/`RANGE_SEMITONES_MAX`) — see `src/pitch/calibration.ts`. Both halves come from the calibration flow (§5.4), not a fixed default.

Chao 1–5 maps to the playable vertical band:

```
y(chao) = 0.80H - ((chao - 1) / 4) * 0.60H
```

### 5.2 Pitch detection pipeline

Analysis window 2048 samples, 1024-sample hop (~47 Hz update rate, one step = 21.3 ms at the 48 kHz most devices use; 50% overlap) — see `src/pitch/PitchTracker.ts` for the exact constants below. Time-based settings (slew, rescue, stale reset, minimum voiced run) are stored in ms or st/s and converted per device (brief 42); frame size, hop and the detection window are still in samples, so a 16–24 kHz device (some Bluetooth headsets) gets a later line (open, see DECISIONS.md).

The line is about **20 ms** behind the voice (median 3; was 40 ms with median 5). MEASURED against Praat on 788 of Jane's clips (`npm run bench`).

1. **Band-limit the search** (`fMax` 400 Hz; the floor follows the speaker: `speakerFloorHz` = clamp(0.6 × centre, 55, 70) Hz, so only voices with a centre under 117 Hz go below 70) to reject most octave errors outright. Octave errors stay rare (0–0.4% of frames).
2. **Voicing gate:** `clarity >= 0.7` (not a stricter textbook 0.85 — NSDF clarity collapses exactly when pitch slews fastest), **plus a glide rescue**: a loud, pitch-continuous, recent frame counts as voiced even below the clarity threshold (`isFrameVoiced()`). Also requires `rms >= noiseFloor * 3`.
3. **Octave-jump correction** against the previous voiced f0.
4. **Median filter**, window of **3** frames (brief 42; must be odd).
5. **Slew clamp** on frame-to-frame movement: 140.6 st/s (3.0 st per hop at 48 kHz), first tuned from a native speaker's fastest measured Tone 4 fall.
6. **Exponential smoothing**, `alpha = 0.85` on the scoring-relevant Y. Chosen on `fixtures/captures` with `npm run tune`; not re-tuned against Praat (UNPROVEN as "best", kept because the scorecard passes with it).

**Visual-only easing is a separate stage**: `tuning().easeTauMs` (default 35ms) eases the *drawn* dot in `run.ts`/`loop.ts`/`Visualiser.tsx` and never touches scoring data.

### 5.3 Unvoiced behaviour

- Grace period: hold the last Y for `tuning().graceMs` (120ms default; 250ms inside a Tone 3 gate — creak concentrates there).
- After grace: drift toward Chao 3 at `tuning().driftChaoPerSec` (default 5.33 chao/s).
- The bird never falls from gravity. Silence is not punished outside gates.

### 5.4 Calibration

Current flow in production (redesigned 29 Aug 2026 — see DECISIONS.md for the two prior flows this replaced):

1. Quiet capture → `noiseFloor`.
2. A short calibration tutorial flies real Tone 1 and Tone 3 gates.
3. The board's **upward** half is anchored off the player's own measured Tone 1 level from that tutorial; the **downward** half off their measured Tone 3 floor. Both are used directly (`reachToToneSpaceUp`/`Down` = 1, no claw-back) — these are actual tones the player produced, not a maximal reach that needs scaling down.
4. Live preview + confirmation before continuing.

Persisted to `localStorage` (the one exception to "no persistence" — a settings value, not game data).

Known flaw of this flow (Phase A §3): the first tone becomes chao 5 by definition, so the board's top is never checked, and the talk middle sits about 1.5 st under the middle of the player's tones.

**New foundation (flag on, brief 50):**

- **No calibration for a new player.** Before the first run (or the first Visualiser visit) they pick "Lower voice" or "Higher voice" once (`VoiceChoice.tsx`); none when the landing demo already saved that choice on this device (`toneflap.voiceStart.v1`, `src/game/voiceStart.ts`). The game flies on the demo's preset (115 / 200 Hz, +6 / −5 st), marked `quickStart` in the settings record, and the learned scale fits it in play with a faster start: the first 3 heard gates close 70% of the gap (`gridLearnStartRate` / `gridLearnStartGates`) and there is no per-run cap until the top and bottom pools are full (`gridLearnUncappedUntilLearned`). Hearts count as normal. MEASURED (`src/dev/bench39/quickstart.mjs`, brief 50 report): a voice midway between the presets loses about one extra heart on gate 1, then flies like a calibrated player.
- **Calibration is a tuner in Settings** (`VoiceTuner.tsx`, logic `src/game/tuner.ts`), Pierre's choice of 22 Nov 2026: **Room** (2 s of quiet, Quiet / A bit noisy / Too noisy with its effect in plain words) → **Talk** (read numbers out loud in your normal voice, any language; 3 s of voiced speech fills the ring; line 3 = the talking median, as the old calibration, moved by `tunerTalkOffsetSt`, default 0) → **媽 mā** (the native example plays, the player says it back; top line = p90 of the take above the middle) → **馬 mǎ** (same; bottom line = p10 below the middle). `settingsFromParts`; the learner's percentiles and creak cut, halves 3–10 st. Every part has the same screen: a ring at the top that fills while the voice is heard (with the number, or the word and pinyin, inside), the mic bars always on, the Visualiser's canvas with the bird on the left and (媽 / 馬) the word's target as a guide. Talk locks when the ring is full; 媽 / 馬 lock on the silence after it, so the whole tone is caught. The bird stops at the lock and the next part slides in. Not heard: "Couldn't hear that", never a wrong result. Done shows Top / Middle / Bottom in semitones with Redo on each; a redo changes only that part. No Hz anywhere. (Tried and dropped on 22 Nov: a middle from tone words, and the four tones mā má mǎ mà; beginners cannot yet produce tones, and "say it high / low" instructions moved the voice. Numbers in the brief 50 report.)
- **Settings card "Your voice":** calibration and learned values side by side (semitones), "Learned from N gates", Calibrate, Adjust one part, Back to calibration (re-seeds the learned scale from the calibration), the last room check. A new calibration, full or one part, re-seeds the learned scale.
- **The learned scale everywhere:** the game, the Visualiser and the public tone checker draw on it when it exists (`withLearnedScale`, read-only), else the calibration, else the default. Only game gates teach it.
- **Learning rules:** the middle from "pitch minus target line" votes; top from first-tone gates whose target reaches chao 4; bottom from third-tone gates whose target reaches chao 1.5 **and that did not cost a heart** (decision 6, 19 Nov 2026). A middle move carries top and bottom with it. **Tone Drill does not vote on the middle** (`middleVote: false`): one-sided votes fed a loop that sank the middle and widened the top half in test 8 (brief 50 report). MEASURED (`grid-learn.mjs`): from a start 2 st off, the middle is within ~1 st after 20 gates.

## 6. Tone gate geometry

**A gate is built from a recorded word, not a hand-drawn tone-mark shape.** Corridor centrelines (`DEFAULT_POLYLINES` in `src/game/tuning.ts`) were measured from Jane's own citation-form takes (`fixtures/captures/jane_ma*.wav`; not re-measured since), not drawn from the ˉˊˇˋ marks — real tones hold, then move fast, which a constant-rate ramp between the mark's endpoints cannot represent. Every shipped word gets its own polyline via `shapeForWord`, built from the same measurement the four fallback/tutorial shapes use (`templateContour`).

Approximate current fallback shapes (2–4 vertices, monotone-cubic spline between them, not straight segments):

| Tone | Shape |
|---|---|
| 1 | flat, ~4.58 (not textbook 5 — where she actually holds a level tone) |
| 2 | dips below its start (~3.0→~1.8), then climbs to 5 and holds |
| 3 | falls to the floor (~2.2→~1.2), a real sample partway up the rise, then holds the peak at 5 |
| 4 | reaches a peak early, falls to the floor (~1.2), holds |

Production per-word shapes are her measured line **moved and stretched onto textbook levels per tone** (`clipNormalize.ts`): the shapes are right (match r 0.96–0.99) but the heights are not where she said them (median gap T4 0.59 chao, `heights.*` on the scorecard).

**New foundation (flag on, `src/dev/local/shapes-v2.json`, brief 43):** every word measured on Jane's one ruler, no per-tone stretch, with a gate set per clip and knee nodes so the target follows her timing. Heights gap T1 0.13, T2 0.12, T3 0.21, T4 0.28, pairs 0.18 chao. Medians over single words: first tone 4.55 (no change), fourth tone starts at 5.00 (was 4.27), second and third tones start lower, third tone ends at 4.50 (was 5). 30 older first-tone words carry one shared +1.08 chao lift and must be re-recorded before go-live.

Every contour completes before the gate ends and then holds its final chao — a speaker who finishes and sustains the note must not fly above a corridor still climbing underneath them.

**Corridor tolerance** starts at `tuning().baseToleranceH` (0.11 × canvas height) and tightens as difficulty ramps (floor 0.07H). It also **widens near each vertex** (`corridorToleranceAt`/`splineAt` in `gates.ts`) — a timing-forgiveness bump shaped through the same spline evaluator as the centreline, concentrated where a speaker's timing error costs the most (the end of a steep climb) and tapering to nothing over flat stretches.

**Collision** requires `tuning().collisionSustainMs` (200ms default) continuously outside the corridor; an unvoiced frame clears the timer rather than bridging two excursions.

**Gate duration is per-word/per-tone** (`tuning().gateDurationS`, currently `{1: 0.55, 2: 1.07, 3: 1.25, 4: 0.6}` seconds), built to equal each clip's own recorded length — except **T1 and T3 have since been tuned shorter than their clips** (a known, unresolved gap between demo length and gate length for those two tones — see ARCHITECTURE.md's Known Limitations and DECISIONS.md). Gate width in px = `tuning().baseScrollSpeed * gateDurationS[tone]`.

**`scrollSpeed` is fixed** at `tuning().baseScrollSpeed` (200 px/s) — it does not increase with difficulty. Difficulty ramps by tightening corridor tolerance (×0.95 per 5 gates cleared, floor 0.07H) and shrinking the rest interval between gates (×0.95, floor `tuning().restMsFloor`). There is no player-selectable pace setting.

### Tone 3

Creaky voice destroys f0 tracking. That creak concentrates on Tone 3 is FALSE for Jane (she creaks most on T4 and pairs, 0–2.8% of frames; T3 0.0–0.4%, brief 40) and for Pierre (1% of frames, brief 41). The mitigations below stay because a learner's low third tone is where creak is most likely; that is ASSUMED, not measured. Mitigations:

- Extended unvoiced grace inside a T3 gate (250ms vs. 120ms).
- 1.3× wider tolerance for T3.
- A gate is never scored a failure from signal loss alone. The test is **absolute utterance duration**, not voiced fraction: the longest voiced run in the gate, merging gaps under `tuning().mergeGapMs` (150ms default), must reach `tuning().minUtteranceMs` (160ms default) or the gate is neutral — "couldn't hear that," no points, no heart lost.
- Gates seed from up to `tuning().preGateBufferMs` (400ms) of pitch history when they open mid-syllable, so an utterance begun just before the gate opened is still claimed.

## 7. Scoring

Per gate, sampled every frame:

```
err_t    = |birdY_t - corridorCentreY_t| / tolerance_t
accuracy = clamp(1 - mean(err_t), 0, 1)   // over voiced frames only
```

| Accuracy | Rating | Points |
|---|---|---|
| ≥ 0.85 | Perfect | 300 |
| ≥ 0.60 | Good | 150 |
| cleared without collision | OK | 50 |
| wall collision | — | lose 1 heart, gate scores 0 |
| no voiced run ≥ `minUtteranceMs` | "Couldn't hear that" | 0, no heart lost |

**Combo:** consecutive Perfect/Good gates multiply score — ×1, ×1.5, ×2, ×3 (caps at ×3). Any OK, collision, or drastic mismatch resets it; an unheard gate is neutral and does not reset it.

**Hearts:** 3 per run.

**Tone classifier (v2, `src/game/toneClassifierV2.ts`), layered on top of corridor scoring, not replacing it.** It measures the shape directly, on real time, with fixed thresholds — no comparison with the averaged shapes. Its thresholds are in chao, so a grid off by 2 st changes the read (production, natural singles: 89.1% → 55.0%). With the new foundation it uses its own set (`readerSettings()` → `toneReaderRuler`): T2/T3 from turn time and rise/drop shares, no absolute "low" vote, five rule-8 guards; held-out half: textbook 100.0%, natural 91.2%, voice 2 st low 80.7% (91.2% after the grid learns), 0 textbook wall hits in every grid case. Family first: level T1 (a flat, high, held tail), fall T4 (a fall from a high peak), dip-rise T2–T3 otherwise. Inside dip-rise, T2 vs T3 is a vote of six cues: when the turn comes, how much of the syllable is spent rising, how fast it rises, how far the voice drops, the drop's share of the movement, and how low the dip goes. The percentage shown is how strong the evidence is; a close call names the nearer tone at a lower percentage.

- `isDrasticToneMismatch` — a confident classifier read of a drastically wrong tone (T1/T4 confused with anything, or a confident T2↔T3 mixup) forces a wall-style collision even if the pitch trace happened to sit inside the wrong corridor. On by default. A T2↔T3 read must also be *decisive* — a strong vote, no single cue arguing hard for the other tone, and no voicing gap in the dip (creak) — so a close call can name a tone but never cost a heart.
- `applyClassifierBoost` — a confident (≥0.9) read of the *correct* tone can raise a gate's accuracy past what corridor tracking alone earned, floored at the "good" threshold. On by default. Never resurrects a collision or an unheard gate.

**On Natural-style gates only the boost runs** (pair gates: neither): a reward can never cost a heart, while the mismatch collision still misreads one of Jane's natural recordings. Tone accuracy (below) still follows the style.

Known gaps in both are documented in `docs/DECISIONS.md`.

### Tone accuracy — a second number, not the score

Every gate also gets a **tone accuracy** (`src/game/toneAccuracy.ts`), 0–100%: did the voice make the right tone shape? The score above asks "did you fly the tunnel on time"; this asks only "was it the right tone", on the player's own clock. The utterance is cut out and time-normalised, so a correct tone said early or late scores the same, and a wall hit is still measured (score 0, tone accuracy whatever the shape earned). Unheard gates have none.

| | Score | Tone accuracy |
|---|---|---|
| Clock | the gate's | the player's own utterance |
| Wall hit | 0, heart lost | still measured |
| Feeds | points, combo, hearts, Perfect/Good/OK, leaderboard | per-tone and per-combo stats, pause/game-over/progress breakdowns, visualiser readout |

Reference: the speaker's averaged shape for that tone, or for that exact pair combo (e.g. every 3+2 word). Parts: shape correlation, movement size (too big penalised like too small) and height; T2 and T3 targets also use the classifier's T2/T3 cue; movement and cue only count as far as the shape matches. Tone 1 (and a 1+1 pair) is judged on flatness and height. A near-flat attempt on a tone that moves scores near 0. Pair combos with a neutral syllable are not measured. Perfect/Good/OK stay score-only; tone accuracy shows as a plain percentage, labelled as such, apart from the score.

Measured on the speaker's own published clips with the same listener that made them (so it shows agreement, not truth), each against an average built without it: the right tone scores a median 0.85–0.95; a tone from another family ~0; a T2 said for a T3 ~0.5, a T3 for a T2 ~0.4; pairs 0.85 against their own combo.

With Praat-checked clips (brief 45, held-out half, median): production 0.77 textbook / 0.70 natural; new foundation 0.84 / 0.79. The two are not on the same ruler, so do not compare a player's numbers across the switch.

**Game-over takeaway:** picks the worst-tone-accuracy tone with enough scored gates, and prefers a mismatch-based phrasing ("Tone 3 gates are landing like Tone 2") when the classifier's misses on that tone are dominated by one specific wrong read.

### 7.1 Weekly leaderboard

The one piece of shared, server-side state. A board is per ISO week
(`"2026-W36"`); the reset is implicit, since a read only ever asks for the
current week. `best_score` is a player's **single best run** that week, not a
cumulative total.

- **Identity is a Supabase anonymous user**, created the first time a player
  joins the board — not at app load. It lives in `localStorage` like any
  session, so clearing storage or switching browsers means a new identity.
  That fragility is the honest basis of the future "sign up to save across
  devices" pitch. In Phase 2 the same user upgrades in place to a permanent
  account, keeping their scores.
- **Names are generated, not chosen** (`BraveSparrow42`). Picking your own is a
  Pro feature. Names are not unique; rows are distinguished by user id.
- **Joining is opt-in**, offered in a modal on game over and only after a
  personal best, so it cannot nag. A player who declines is offered again at
  their next best. Once joined, every scored run submits silently.
- **Reading the board is tier-gated, joining it needs an account.** A guest
  sees the board and their own would-be rank but cannot join — no identity to
  post under. A free account joins under its generated name; Pro gets a
  chosen one. `Leaderboard.tsx` shows the top 10 plus the player's own pinned
  row to anyone without the full-board entitlement; Pro sees the whole thing.
- **Writes are server-authoritative and identity-gated.** The browser cannot
  write a score at all; `api/score.ts` verifies the session, rejects an
  anonymous one outright (a guest cannot join — see above), bounds the value,
  computes the week from server time, and raises the standing best only. This
  stops casual spoofing; it is not full anti-cheat, which remains out of
  scope.
- **It can never break a run.** Every call resolves; a failure shows an empty
  board, not an error.

### 7.2 Accounts and tiers (built, live — reachable by a player)

Three tiers, two gates: **guest** (anonymous/signed-out — 3 runs/day, local
progress only), **free** (email account — 10 runs/day, saved+synced progress,
a real board row, per-tone visualiser practice, ~5 words/tone), **pro** (paid
— unlimited runs, every word, full history, customization). Signing up is
Gate 1 (guest→free): persistence and run cap, not a paid feature. Pro is
Gate 2 (free→pro): depth, content and customization, not run quantity.

- **Adding an email upgrades the player's existing anonymous user**, keeping
  their id and therefore their scores. There is no guest-data migration.
  Email+password is the primary method now; magic link is offered as a
  secondary path.
- **Renaming needs Pro, not merely an account.** Free accounts can still write
  their own `profiles` row (the stats sync depends on that), so the gate is a
  `BEFORE UPDATE` trigger on `profiles` that blocks a `display_name` change
  unless the player's `entitlements` row has `has_access` — a check no RLS
  policy can express per-column.
- **`has_access` is server-written only** (an `entitlements` table, no client
  write policy), read client-side for tier resolution, and set by
  `api/webhook-ls.ts` — the Lemon Squeezy webhook, the only writer. It
  verifies the delivery's HMAC-SHA256 signature over the raw body before
  parsing anything, and identifies the buyer only by
  `meta.custom_data.user_id` (carried through the checkout link), never by
  the order's email. Writes are absolute (`has_access = true`/`false`), so a
  retried or out-of-order delivery converges instead of drifting. A tier read
  is UX gating only, never the security boundary.
- **The server owns an account's progress** (brief 05). Every finished run of
  a free or Pro account is posted once (idempotent, retried from a local
  outbox) and ADDED: counts, best score, words played, per-tone/per-combo
  tone accuracy (`tone_accuracy_stats`) and the streak with its last day. Every
  device shows the same numbers; the device keeps only a cache. A guest's
  local progress is added to the account once when they sign up or sign in.
  Free accounts keep their last 5 runs on the server; Pro keeps every run.
- **An anonymous player's stats never reach the server.** Row-level security
  on `tone_accuracy_stats` enforces that, rather than trusting the client not
  to ask. (`tone_stats`, the pre-tone-accuracy table, is deprecated: no longer
  read or written, kept until no old client can still write it.)
- **`TIER_LIMITS` (`src/game/tiers.ts`) is enforced.** The run cap
  (`runsPerDay`) is server-authoritative for accounts (`api/run.ts`,
  `daily_runs`) and device-local for guests, who have no durable identity for
  a server row to count against. The visualiser slices its per-tone word list
  to `wordsPerTone` (`wordsOfTone`'s `limit` parameter — the scored game's own
  word picker never passes a limit, so a guest's zero-word visualiser cap
  cannot starve a real run). The leaderboard's visibility follows
  `leaderboardFull` (§7.1).
- **A Pro player's run log is server-stored, from the moment they go Pro.**
  `run_log` holds one row per run in every mode: server time, the player's
  local day (bounded like `api/run.ts`'s), mode, score, gate count, end reason
  (`finished`, `out_of_hearts`, `quit`, `restart`), the run's average tone
  accuracy, and per-tone / per-combo `{gates, accSum}` for the trend. The sole
  writer is `api/runlog.ts`: it verifies the session, rejects anonymous
  sessions, requires `has_access`, and bounds every value. Free runs are never
  stored server-side and nothing is backfilled; the read is owner-only RLS.

**Launch gates on the Supabase project** — custom SMTP (the built-in sender
allows ~2 emails/hour and is documented as unfit for production), an
allowlisted redirect URL per origin, and leaked-password protection (password
sign-in ships now). See ARCHITECTURE.md's "Supabase auth settings". These are
settings, not code, and they now affect real signups.

## 8. Screens

Actual screen set (`src/app/GameApp.tsx`'s `Screen` type): `play` (title/home), `modes`, `howto`, `calibrate`, `finetune`, `voiceChoice` and `tuner` (new foundation, brief 50), `tutorial`, `seeding`, `tutorialdone`, `game`, `drill`, `learn`, `gameover`, `settings`, `visualiser`, `progress`, `profile`, `lab` (dev only), `devlogin` (dev only).

**Run modes** (`RunMode` in `src/game/run.ts`): `game` (the real run), `tutorial`, `single`, `drill` (practice one tone repeatedly), `learn`, `pairs` (two-syllable words, shuffled across every combo the tier's inventory can build or drilled on one combo). Chosen from the `modes` screen.

- **Title/Play home** — Play, Modes, Calibrate, Settings, How to play, and tabs into Progress/Profile.
- **Calibration** — as in §5.4, plus a re-calibrate/forget path from Settings.
- **Settings** — voice (calibration read-back, re-calibrate, forget), tunnel width, motion preference, link into the visualiser. The voice section also carries the **recorded-voice switch**: which speaker's recordings the player hears and whose corridors they fly. It is auto-picked from their measured f0 centre during calibration and never re-guessed once chosen, and it is hidden entirely while fewer than two speakers are active — so with today's one-voice roster it does not render. It matches pitch range, not the player: a low-voiced woman flying the man's recordings is the intended outcome. Settings also carries a **word mix** control (single / pairs / a shuffled mix) for the classic `game` mode, hidden the same way while the inventory holds no multi-syllable word.
  **Speech style** (Proficiency section): *Textbook* (slow, clear) or *Natural* (everyday speed) — which of Jane's two recordings of each word plays, and so which corridor, gate width and cue timing a gate uses. Device-local, default Textbook. Free and Pro choose; a guest sees the control disabled and always plays Textbook. It applies to game runs and the visualiser; the calibration flight and the guided tutorial are always Textbook. A word with no Natural take is left out of a Natural run's pool rather than falling back. In Natural, the tone-mismatch classifier and its boost (§7) are off, so a correct Natural speaker never loses a heart to it; tone accuracy is judged against the Natural averages. Stats, the board and the run cap are one pool across both styles.
- **Tone visualiser** — no gates, no scrolling, no score; x is time-since-utterance-began so repeated attempts overlay each other and the target contour. Each attempt shows its tone accuracy (the same measure as the game's, §7), and the standalone tone classifier gives a live read of which tone a shape most resembles.
- **Tutorial run** — fixed short sequence, one tone type at a time, double tolerance, no hearts, no scoring, text cue per gate.
- **Drill** — repeated single-tone practice, picked from `modes`.
- **Game** — the scored run: hearts, combo, difficulty ramp.
- **Tone pairs** — the `pairs` run mode: shuffle across every two-syllable combo the tier's own words can build a gate from, or drill one combo. The corridor is measured from the speaker's own two-syllable contour, not built from per-tone templates (§6 and ARCHITECTURE.md's "Tone pairs" section have the detail). The tone-mismatch classifier and its accuracy boost (§7) are both off for these gates; per-tone stats don't count them either — their tone accuracy goes to per-combo stats instead. Both explicit, not silent single-tone shortcuts.
- **Game over** — total score, best combo, a tone-accuracy breakdown of what was played this run (single tones as tiles, pair combos as a list weakest first, capped at 4 with "show all"), one-line takeaway (§7). The pause menu shows the same breakdown mid-run, in every mode with stats.
- **Progress, tone evolution (Pro)** — "See how your tones evolve over time": per tone and per pair combo with ≥5 heard attempts, the player's own average shape drawn over Jane's, with a fainter earlier average (1 or 2 months ago, or a chosen date) to compare against; the count behind each line is shown. Stored as per-day sums in `player_tone_shapes`, written only by `api/shapes.ts`, captured only for Pro (all game modes, not the visualiser; wall hits count, unheard gates don't). The player's line is in their own calibrated chao space, Jane's in hers — shape compares directly, height only as far as calibration lines up. Guest/free see a Pro teaser.
- **Progress, Pro accuracy trend** — the "Accuracy progress" tab draws tone accuracy **per day**, per tone and per pair combo the player has data for. Stored one row per run, every mode, in `run_log`, written only by `api/runlog.ts` while Pro (§7.2). Free and guest keep the device-local last 5 and the labelled example-data teaser. A new Pro player with no server rows yet sees their local last 5 and a note that full history starts now.
- **Progress** — run/gate/word counts and tone accuracy: free and guest always over the last 5 runs; Pro picks Last 5 / Last 50 / All time. The run list shows the latest 5 for everyone. For an account all of it is read from the server; a guest's is device-local. Lifetime run/gate/word counts and the last 5 runs' per-tone tone accuracy (plus a "Tone pairs" list once the player has flown pairs), from `runHistory.ts` (device-local), plus the live weekly leaderboard (§7.1), which is the one section here reading from a server.
- **Profile** — real account UI now (`src/ui/AccountCard.tsx`): signup/login/rename for a player with an account, backed by the same local-first stats. Shows the daily run count against the player's actual tier limit (`dailyLimit.ts`/`TIER_LIMITS`) and their board name, generated or chosen (Pro only), so they can find their own row.

### HUD (in-game)

- Target syllable in pinyin with tone mark + hanzi + tone number, shown as the gate approaches
- Score, combo multiplier, hearts (left); the mic chip and Pause (right)
- The mic chip (brief 57): a ring that shows how clearly the game hears the player's voice (pitch clarity, not volume: a far mic in an echoing room gives a small ring). Amber with "Mic too quiet? Tap" after repeated "couldn't hear" gates, or "Mic too loud? Tap" when the signal clips. Never a score. A tap pauses into the mic card: tips for this device and "Check my voice" (calibration, the run ends as a quit). Same chip in the Visualiser, as a sheet. Game over no longer offers "Fine-tune calibration".
- Chao 1–5 grid as faint horizontal guide lines
- The bird's trail: its last `tuning().trailSeconds` (1.0s default) of movement, the player's actual pitch contour drawn live, against a faint dashed ghost of the corridor centreline inside a gate

## 9. Audio reference

**Source:** a roster of recorded speakers, not one. 120 words (30 per tone) per voice, recorded at `/record` and cut with `npm run process-clips`; Jane (native Taiwanese speaker) is the default speaker and, today, the whole roster. Each voice carries its own measurements — polyline, onset, clip length — so the corridor a player flies is measured from the clip they just heard. Clips are served per speaker at `/clip/:speaker/:id`. Not a third-party corpus — no MSU Tone Perfect, no audio-cmn; those were early options, never shipped, and no code references them today. See ARCHITECTURE.md's "The clip catalog and its Worker" section for the recording→corridor pipeline; the DB/R2 migration is complete, and the pre-migration `public/ref/*.wav` + manifest path was retired in Task 13 (Sep 2026).

**Two styles per word.** Jane recorded each word twice: *textbook* (slow, exaggerated, the default) and *natural* (everyday speed). A recording is a row in `word_clips` keyed `(word, speaker, style)`; the Speech style setting (§8) picks which one a run or the visualiser plays. Clips are served at `/clip/:speaker/:id?style=` (textbook when absent). The bundled fallback catalog is textbook only.

Reference audio plays before the gate arrives (call-and-response): hear it, then produce it. `src/audio/reference.ts` handles playback and falls back to a synthetic sweep through the player's own calibrated range if a clip fails to load/decode — now also the fallback for an unauthorized or unreachable clip fetch (a missing play ticket, a 403 on a pro word without access, a network failure against the Worker), not only a decode error.

## 10. Edge cases

| Case | Behaviour |
|---|---|
| Mic permission denied | Friendly screen explaining the game is unplayable without it, with browser-specific re-enable instructions |
| No microphone present | Same screen, different copy |
| iOS Safari | `getUserMedia` and `AudioContext.resume()` both require a user gesture, behind an explicit "Tap to start." |
| `AudioWorklet` unsupported | Unsupported-browser message. Never silently falls back to `ScriptProcessorNode`. |
| Tab backgrounded / `visibilitychange` | Pauses immediately, suspends the AudioContext |
| Voice outside calibrated range | Clamps to Chao 1 or 5 |

## 11. Known limitations of the flying game — state these in the product, not just here

1. **Humming beats it, partially.** No syllable verification, but the tone-mismatch classifier (§7) now catches some of the worst cross-tone cases — not a full fix, and it has its own documented gaps (DECISIONS.md).
2. **Two syllables at most, no connected speech.** Tone pairs (§8) fly real two-syllable words with a shape-agnostic corridor, so a player's natural sandhi is not fought — but nothing teaches sandhi as a rule, and nothing past two syllables is supported.
3. **Tones aren't only pitch.** Duration and amplitude carry real cues the game doesn't measure.
4. **T1/T3 gate duration no longer matches their reference clip's length** (§6) — a known scoring/demo mismatch, not yet resolved.
5. **Vocal fatigue.** Runs are kept short by design.

## 12. Open questions

- Does the trail read better as a solid line, dots-per-frame, or a fading ribbon? (Unresolved — not re-verified since the original v1 build; check current `render/` before assuming either way.)
- Which register (Taiwan vs Beijing) should new content default to if the inventory is ever extended past Jane's voice with a speaker from a different region? Still open — today's second-voice work only adds gender variation, not region.
- Does anyone play it twice? Read this from PostHog, not a local report script.
- Tone pairs shipped (four words, `tonepairs-v1`). Should the next content batch grow that same list, or start a second one? And is `multiGateChance` (0.5, unmeasured) the right default mix once there's enough pair inventory to actually feel a difficulty curve? See ARCHITECTURE.md's "Tone pairs" section.
