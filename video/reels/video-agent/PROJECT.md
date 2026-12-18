# FlappyTone: project file for the reel-editing skill

Read by the `reel-editing` skill (`~/.claude/skills/reel-editing`, repo `~/repos/Pierrebuilds/Skills`) before every edit. This file wins over the skill.

## Where things are

- **Reels** (`<reels>`): `video/reels/`. Each reel: `video/reels/<slug>/`. Only `source/` (spec + HTML components) is committed; takes, frames and renders are gitignored. Run commands from the FlappyTone repo root.
- **Scripts**: the vault, e.g. `10 Projects/FlappyTone/Content/Storytelling campaign Dec 2026 - story piece, emails, Reels.md` → Reel scripts.
- **Reference reel**: `video/reels/reel-1-7eleven/source/` (spec, `_kit.js`, the scene components).
- **B-roll**: gameplay clips in `video/public/clips/*.mp4` (copy into the reel's `assets/`). New gameplay: the `demo-video` skill (FlappyTone repo).
- **Report**: a note in the vault `10 Projects/FlappyTone/Content/`, `author: claude`.
- **Content folder** (studio-script, insta-audit, outliers): the vault, `~/Workspace/10 Projects/FlappyTone/Content/Studio/` (research and scripts never go in this repo). Every `.md` there starts with vault frontmatter: `type: note`, `source: claude`, `project: "[[FlappyTone]]"`, `created: YYYY-MM-DD`. `voice.md` describes Pierre: draft it from `Content/Messaging library.md`, `30 Resources/Glossary.md` and his memos, and show it to him before saving.

## Look

- **Default style: FlappyTone Sky** (Pierre, 17 Dec; `styles/flappytone-sky`): the game's stepped pixel sky + grass above the camera (`assets/sky.png`, captured from Reel 1's `source/sky-bg.html`, set as `paper: {bg: 'velvet', texture}`), Lilita One titles + Figtree text, white cards with a 5 px `#1d3a17` outline and a hard 8 px shadow, captions as outlined chips (`captions.outline` + `captions.hard`).
- **The bird** (`public/Bird-{hor,up,down}-no-halo.png`; the style ships them in `styles/flappytone-sky/assets/`, with `sky.png` and `logos/flappytone.png`, and `init` copies them into each reel) is in most scenes: it reacts (hops, looks down) and draws every tone line.
- **Any tone shown = the visualiser look**: `chart()` in Reel 1's `source/_kit.js` draws Chao lines 1-5, the tone's target zone and dashed reference from the game's own shapes (`TONES`, third tone = the measured dip), and the bird flying the trail. Tone shapes, before/after: an HTML component like `reel-1-7eleven/source/tones.html` (líng rising vs yī flat).
- **Scenes** like Reel 1: `hook` (package crossed out), `counter` (phone types 302 → speech bubble → clerk's slip 312 → POS "No package"), `tones`, `taiwan` (tone + vowel into the ear), `flip` (買 mǎi → 賣 mài card flip). `_kit.js` helpers: `pop`, `shake`, `ramp`. Icons used: `package`, `ear`, `cross`, `phone`...
- Digits in Fraunces read as letters (its 1 looks like I): set numbers in Hanken Grotesk.
- Old cream look: Reel 1 `source/paper/` + style `flappytone` (cream paper `#f7f1e3`, ink `#241d15`, green accent `#1c7a63`, beak `#c98a3c`, Hanken Grotesk + Fraunces, ink caption band on the seam, split seam 1160).
- 1.15x pace. No music (Pierre, 17 Dec 2026: "no music for now").

## Edit rules

- Cut non-FlappyTone brand names.
- CTA: `comment` scene typing `TONES`, full camera.
- `captions.replace` for pinyin and names (`lean` → `líng`, `seven eleven` → `7-Eleven`).

## On-screen rules

- Hanzi Traditional only (check against a Traditional reference). Pinyin with tone marks.
- Tone names: "first tone" ... "fourth tone", never "Tone 3" / "T3".
- Never "Pip", never name Jane ("our native speaker"). Comment keyword: TONES.
- No em-dashes in on-screen text.

## Publishing

Read by the `publish` skill (and youtube-upload / instagram-upload / tiktok-upload).

- **Browser**: `social` Chrome profile, `--connect 9222` (logged in to all three).
- **YouTube**: channel `UCbQgb4U447LLXzvL33nK1pw` (@flappytone). Title = `post.md` title, or the hook line + ` | Mandarin tones` when under 70 characters (Reel 1: "One wrong tone and I couldn't pick up my package at 7-Eleven | Mandarin tones"). Description: channel default.
- **Instagram**: @flappytone. **TikTok**: Flappytone.
- **Caption** (IG + TikTok, same text): Pierre's lines from the video, the video's CTA (Comment TONES and I'll send you a free tone test.), then `#mandarin #learnchinese #taiwan`. Pierre, 17 Dec 2026: "reuse whatever is in the video".
- **Cover**: `output/<slug>-poster.jpg` on all three (Pierre, 17 Dec 2026).
- **Default time**: 20:00 Taipei (TW evening + US East morning: TW and US are the top 2 countries in PostHog). Dates: the Reels calendar in the campaign note.
- **Ledger**: `output/published.json` (gitignored with the rest of `output/`).
