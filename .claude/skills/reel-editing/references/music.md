# Music for shorts

The library in `assets/music/` holds 8 calm tension beds generated in code (`engine/music.mjs`), so there are no rights to clear and they cost nothing. Each runs about 2 min 30 and is mastered at -16 LUFS. `tracks.json` lists the id, name, bpm, desc and dur of each one. Claude cannot hear a bed: check one with a spectrogram if needed.

```js
music: { bed: '<id>', offset: <s> },   // resolves to <skill>/assets/music/<id>.mp3 on any machine
```

- `bed` picks a library track by id. `src` takes any other file instead (a track the creator has the rights to). If the creator profile sets `music.src`, that track wins over the library. `mute: true` = no music.
- Use the generated score (no `bed`, no `src`) only when the short needs its `music.breaks` drum drops or the `pause` tape stop, since a library bed does neither. Also use it when the creator asks for it.
- Long-form (`format: 'youtube'`): `music: { chapters: [[at, '<id>'], ...] }` (SOURCE s) plays one bed per chapter, with a 2 s crossfade centred on each `at`. Without it, one bed runs the whole video.
- The beds stay calm under the voice on purpose. Busy AI-generated tracks were tested and rejected as too dynamic under a voice, so never swap in one of those.

## Pick by what the viewer should feel at the hook

| Track (`id`) | BPM | Energy | What it sounds like | Perfect for | Avoid for |
|---|---|---|---|---|---|
| Sonar (`sonar`) | 80 | 1, the calmest | Sonar pings in echo, deep drone, slow pulse | Serious or reflective takes: careers, "is AI replacing devs", a confession, a lesson learned. Also dense explanations and fast talkers, since it leaves the most room for the voice. **Rejected under a voice upstream** (its pings read as odd noises): never in a talking-head short | Hype, launches, any talking-head short |
| Investigation (`enquete`) | 90 | 2 | Low drone, filtered pulse, heartbeat, muted piano | Revelations and behind the scenes: "I found out", what a company really pays, a leak, numbers nobody shows, story-led shorts. **Default when unsure** | Upbeat tutorials |
| Thriller (`thriller`) | 84 | 3 | Staccato 3-3-2 ostinato, distant low impacts, dark piano | Drama and warnings: controversies, lawsuits, security holes, "stop doing this", company vs company, a model that cheats | Good news, wins |
| Stakeout (`filature`) | 92 | 3 | Muted pluck ostinato, prowling double bass, film-noir vibraphone | Hidden tricks and secret features, a competitor's quiet move, "they don't want you to know", clever hacks. Slightly playful | Emotional or heavy topics. Its brushed hit every ~1.3 s sounds like a sound effect under motion design: use it low-passed at 2.4 kHz (project copy, `music.src`) |
| Dark arpeggio (`arpege`) | 96 | 3 | Synth arpeggio that opens slowly, pulsing bass, distant lead | AI news: a new model or tool, how something works, AI product demos. **Default for tech topics** | Personal stories |
| Dark code (`code-noir`) | 98 | 4 | Muted minimal techno, soft kick, dub chords in echo, pumping bass | Building and coding: vibe coding, Claude Code sessions, workflows, screen recordings, setups, "I shipped X in 1 day" | Drama |
| Countdown (`compte-a-rebours`) | 100 | 4, rising | Ticking clock, pulsed bass that opens, rising pad, distant impacts | Time pressure and verdicts: launches and promos ending ("24h left"), challenges ("I have X hours to..."), races and benchmarks with a winner. It is the only bed that clearly builds, so land its `c` on the payoff. **Rejected under a voice upstream** (the ticking runs the whole short, too loud): keep it for paper-only races without voice | Any talking-head short, calm explainers |
| Neon (`neon`) | 104 | 5, the most energetic | Pumping 16th arpeggio, octave bass, distant lead, city at night | Hype and wins: launch announcements, revenue/MRR/results, a big release. Also paper-only motion videos, races and X posts, where the music carries everything | Serious or sad topics |

Fast pick:

| The viewer should feel... | Bed |
|---|---|
| Curious about a secret | Investigation, or Stakeout if it is a trick |
| Worried or outraged | Thriller |
| Impressed by new tech | Dark arpeggio |
| Like building something | Dark code |
| Time pressure ("who wins?") | Countdown |
| Excited | Neon |
| Thoughtful | Investigation (never Sonar, rejected under a voice) |

Tie-breakers:

- **Voice density:** a fast, dense talker goes one step calmer (Investigation; Sonar is rejected under a voice). A sparse voice with lots of paper can take one step more (Dark code, Neon).
- **Rotation:** never use the bed of the previous short again. Check the last few:
  ```bash
  ls -t <shorts folder>/*/source/spec.js | head -5 | xargs grep -hoE "bed: '[a-z-]+'|music/[a-z-]+\.mp3"   # <shorts folder> = folders.shorts of the profile
  ```
- **Say which bed you picked and why** in one line when you hand the short over, so the creator can swap it.

## Pick the moment (`offset`)

Every bed follows the same arc:

1. `intro`, 4 sparse bars.
2. `a`: the pulse or bass comes in.
3. `b`: the fullest groove before the break.
4. `brk`: drums and bass drop out (8 bars, 4 for arpege and sonar).
5. `c`: everything, plus a high layer.
6. `out`.

Times are seconds into the FILE:

| id | a | b (what enters) | brk | c | out |
|---|---|---|---|---|---|
| enquete | 10.7 | 42.7 (heartbeat, keys) | 85.3 | 106.7 | 138.7 |
| arpege | 10.0 | 40.0 (kick) | 80.0 | 90.0 | 130.0 |
| filature | 10.4 | 41.7 (vibraphone, hats) | 83.5 | 104.3 | 135.7 |
| compte-a-rebours | 9.6 | 38.4 (piano, impacts) | 76.8 | 96.0 | 134.4 |
| sonar | 12.0 | 48.0 (arpeggio) | 84.0 | 96.0 | 132.0 |
| code-noir | 9.8 | 39.2 (kick, hats) | 78.4 | 98.0 | 137.1 |
| thriller | 11.4 | 45.7 (piano) | 80.0 | 102.9 | 137.1 |
| neon | 9.2 | 36.9 (kick, hats) | 73.8 | 92.3 | 138.5 |

`offset` is in FILE seconds. P and E below are SHORT seconds: the short-time column of `files/words.md`.

- **Default:** `offset` = the `a` time. A short has no room for a 10 s intro, so the pulse should already be there on frame 1. `b` then lifts the energy about 30 s in, where most shorts need it.
- **One big payoff** (reveal, verdict, number, CTA) at short time P: set `offset = c - P`. The break then opens a 10 to 20 s pocket of air just before P, and the full section lands on the payoff. Best with Countdown, Neon and Dark code.
- **A full-camera emotional line** at short time E: set `offset = brk - E`. The drums leave exactly when the creator talks to the lens.
- **Never pass `out`:** keep `offset + short length` under that track's `out` time. Past it the bed thins out and loops back to its intro.
- The audio step fades the bed in over .4 s and out over the last 1.2 s, and ducks it under the voice. Leave `mix` at its defaults (bed -28 LUFS, duck .5, master -14).

## Regenerate or extend

- **The masters** in `assets/music/` are the exact files that were picked by ear. If they disappear, run `node <skill>/engine/music.mjs` (run it in the background). It renders `LIBRARY` (in `music.mjs`) at seed 11 back into `assets/music/`.
  - It gives the same notes and arrangement.
  - Noise textures (hats, wind, plucks) come out as a different take, because the masters predate the per-render noise seed.
  - Renders are reproducible since that seed: same id and seed give the same bytes.
- **A new style** goes in `engine/lib/chill-styles.js`, in the section "tension, in the vein of enquete and arpege".
  1. Render it to a scratch dir: `node music.mjs <id> --out <dir>`.
  2. Let the creator listen.
  3. Only after they keep it, add the id to `LIBRARY` and a row in both tables here.
- **Styles left in the code but not kept:** these are not for shorts by default.
  - chill: `lofi-nuit`, `nappe`, `piano-feutre`, `dub`, `trip-hop`, `nostalgie`, `bali`, `jazz-feutre` (ids kept from upstream)
  - tension: `labo`, `nuit-blanche`
  - `node music.mjs --all --out <dir>` renders all 18.
