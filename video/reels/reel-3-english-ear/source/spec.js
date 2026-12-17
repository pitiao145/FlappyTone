// Reel 3 · English trained your ear to ignore tones (harsh truth). Script: vault "Storytelling campaign Dec 2026" → Reel scripts → Reel 3.
// All times are SOURCE seconds of the raw take (assets/words-scribe.json, files/words.md).
// One continuous take, hook said twice (take 1 kept, Pierre 17 Dec), spoken slates "One".."Nine", a false start on line 4.
//
// Beats (seam: 1160 split, 0 full camera). Components are timed in SHORT seconds (τ) from their start: recapture after a cut change.
//  A   9.4  hook: tone shapes bounce off an ENGLISH wall, IGNORED          split  (source/hook.html)
//  B  32.3  "English or French... non-tonal... the only tones... questions" split  (questions.html)
//  C  48.7  "your voice goes up... like what?... same meaning"             split  (what.html)
//  D  64.2  "No one ever taught us... It's just a concept we don't know"  full camera
//  E  96.7  "the word tang and tang... táng is sugar, tāng is soup"        split  (tang.html, cards flip)
//  F 122.6  "It's not like we're stupid..."                                 full camera
//  G 136.1  "your ear... your eyes... flat line, rising line... why I built" split (eyes.html)
//  H 151.0  "tone visualizer... say a word, see your tone drawn on a grid"  B-roll: the app's visualiser, táng then tāng
//           (demo/scenarios/reel3-tang-visualiser.json, rendered by the demo-video skill; simulated words)
//  I 162.8  CTA "try the tone visualizer for free, link in bio"             full camera + bio card (bio.html)
window.SPEC = {
  title: 'Reel 3 · English trained your ear to ignore tones',
  media: {
    hook: { src: 'assets/hook.mov', width: 1080, alpha: true },
    questions: { src: 'assets/questions.mov', width: 1080, alpha: true },
    what: { src: 'assets/what.mov', width: 1080, alpha: true },
    tang: { src: 'assets/tang.mov', width: 1080, alpha: true },
    eyes: { src: 'assets/eyes.mov', width: 1080, alpha: true },
    bio: { src: 'assets/bio.mov', width: 1080, alpha: true },
    vis: { src: 'assets/visualiser.mp4', width: 1080 },
  },
  cam: { crop: [0, 0, 1080, 1920], eyes: [604, 757] },   // face detected on this take
  // Only the slates, the second hook and the false start. Pauses and walk-aways are cut by the voice detector in prepare.
  cut: [
    [0, 9.4],           // before the hook
    [14.0, 32.2],       // hook take 2 ("Your ear was trained...") + slate "One"
    [44.5, 48.6],       // slate "Two"
    [61.5, 64.1],       // slate "Three"
    [69.5, 82.9],       // slate "Four" + false start "It's like a concept... we were... again"
    [86.68, 96.6],      // the stare down at the script after "importance of it" (Pierre) + slate "Five"
    [108.4, 112.4],     // slate "Six"
    [116.6, 122.5],     // slate "Seven"
    [129.6, 136.0],     // slate "Eight" (133.3)
    [145.0, 148.6],     // slate "Nine"
    [166.4, 999],       // tail
  ],

  layout: { keys: [
    [0, 1160],          // A-C
    [64.16, 0],         // D full camera
    [96.66, 1160],      // E tang
    [122.61, 0],        // F full camera
    [136.14, 1160],     // G eyes
    [162.82, 0],        // I CTA
  ] },
  zoom: { keys: [[0, 1],
    [68.4, 1.08, 400], [70, 1, 400],          // "could change its meaning"
    [123.4, 1.08, 400], [124.8, 1, 400],      // "we're stupid"
  ] },

  actors: [],

  scenes: [
    { type: 'overlay', layer: 'over', media: 'hook', from: 9.4, to: 32.32 },
    { type: 'overlay', layer: 'over', media: 'questions', from: 32.32, to: 48.69 },
    { type: 'overlay', layer: 'over', media: 'what', from: 48.69, to: 64.16 },
    { type: 'overlay', layer: 'over', media: 'tang', from: 96.66, to: 122.61 },
    { type: 'overlay', layer: 'over', media: 'eyes', from: 136.14, to: 150.98 },
    { type: 'overlay', layer: 'over', media: 'bio', from: 162.82, to: 999 },
  ],

  // the app's visualiser on "tone visualizer... say a word and see your tone drawn on a grid": táng (rising), then tāng (flat)
  broll: [
    { media: 'vis', from: 150.98, to: 159.85, offset: 0, zoom: .03 },
  ],

  music: { mute: true },
  sfx: { swish: 0, accents: 0, extra: [[13.28, 'thud', -6], [36.48, 'pop', -8], [112.93, 'pop', -8], [114.53, 'pop', -8]] },

  captions: {
    replace: [
      ['thought', 'taught'], ['meaning.4.', 'meaning'],
      ['tang and tang', 'tāng and táng'], ['but tang', 'But táng'], ['and tang is', 'and tāng is'],
      ['flappy tone', 'FlappyTone'], ['importance', 'importance of it.'],
    ],
    emph: ['ignore', 'non-tonal', 'questions.', 'what?', 'meaning', 'meaning.', 'sugar', 'soup.', 'eyes', 'rising', 'free,'],
    hide: [],
  },
};
