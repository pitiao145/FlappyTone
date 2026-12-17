// Reel 1 · 7-Eleven (story). Script: vault "Storytelling campaign Dec 2026" → Reel scripts → Reel 1.
// All times are SOURCE seconds of the raw take (assets/words-scribe.json, files/words.md).
// One continuous take with spoken slates ("Number two"...) between lines: `cut` drops the slates, the false starts
// (L7 first try 127.9-133.5, CTA first try 171.9-181.4) and the dead air. Hook said once (2.7 s), no repeat at the end.
//
// Beats (seam: 1160 split, 0 full camera):
//  A  2.7  hook board on frame 0: "1 wrong tone" / "= no package"            split
//  B 17.6  "When I just moved to Taiwan..."                                   full camera (story)
//  C 29.5  "last 3 digits of your phone number... 302"                        split, phone number, 302 in green
//  D 40.4  "...and was like: sān līng èr"                                      split, syllables pop on the words
//  E 53.6  "the clerk writes down the number... no package"                   split, 302 → 312, "No package"
//  F 70.5  "zero is líng, it rises... one, yī, high and flat... understood it as one"   split, tones component
//  G 100.2 "people in Taiwan rely on tones and vowels... auto-correct"        split, tone + vowel board
//  H 110.8 "because I said ling high and flat, they heard... one"             split, līng → yī board
//  I 136.6 "your pronunciation can be very good, but..."                      full camera
//  J 148.7 "Get the tone wrong and it's a different word."                    split, title
//  K 157.7 "That's why I built a game..." logo, then gameplay B-roll on "fly a bird through tunnels"
//  L 184.5 CTA: "Comment TONES..." full camera + comment composer typing TONES
const LOGO = 'assets/logos/flappytone.png';
window.SPEC = {
  title: 'Reel 1 · 7-Eleven',
  media: {
    flight: { src: 'assets/flight-sky.mp4', width: 1080 },   // demo/scenarios/reel1-sky-flight.json (pixel-flappy theme); old cream clip: assets/flight.mp4
    tones: { src: 'assets/tones.mov', width: 1080, alpha: true },
    // motion components (source/<name>.html, timed in SHORT seconds from the overlay start; recapture after a cut change)
    hook: { src: 'assets/hook.mov', width: 1080, alpha: true },
    counter: { src: 'assets/counter.mov', width: 1080, alpha: true },
    taiwan: { src: 'assets/taiwan.mov', width: 1080, alpha: true },
    flip: { src: 'assets/flip.mov', width: 1080, alpha: true },
  },
  cam: { crop: [0, 0, 1080, 1920], eyes: [584, 820] },   // face detected on this take
  // Only the slates and false starts. Pauses and walk-aways between lines are cut by the voice detector in prepare
  // (fork: engine/speech.mjs). Each range sits inside the silences around what it drops, so no kept word is clipped.
  cut: [
    [0, 2.6],           // before the hook
    [7.0, 17.3],        // slate "One"
    [24.5, 29.3],       // slate "Two"
    [48.0, 53.3],       // slate "Number four"
    [62.0, 70.2],       // slate "Number five"
    [96.5, 100.0],      // slate "Number six"
    [123.0, 136.9],     // slate "Number seven" + false start + "So" (he glances sideways on it): starts on "when learning"
    [153.0, 157.62],    // slate "Number eight"
    [169.5, 184.3],     // first CTA try + "okay again, again"
    [190.45, 999],      // tail: he moves right after "are"
  ],

  layout: { keys: [
    [0, 1160],          // A hook
    [17.57, 0],         // B story, full camera
    [29.47, 1160],      // C phone number
    [136.61, 0],        // I full camera
    [148.72, 1160],     // J title
    [184.48, 0],        // L CTA full camera
  ] },
  zoom: { keys: [[0, 1],
    [142.21, 1.08, 400], [144.6, 1, 400],      // "won't understand you"
  ] },

  actors: [],

  scenes: [
    // A hook, readable on frame 0 (also the cover): package on the counter, crossed out on "couldn't" (source/hook.html)
    { type: 'overlay', layer: 'over', media: 'hook', from: 2.6, to: 6.7 },
    // C-E phone types 302 → me: sān līng èr → the clerk writes 312 → "No package" (source/counter.html)
    { type: 'overlay', layer: 'over', media: 'counter', from: 29.47, to: 59.5 },
    // F líng (rising) vs yī (flat): HTML component source/tones.html, captured to assets/tones.mov
    { type: 'overlay', layer: 'over', media: 'tones', from: 70.51, to: 94.2 },
    // G Taiwan: tone ✓ + vowel ✓ go into the ear, the rest blurs out (source/taiwan.html)
    { type: 'overlay', layer: 'over', media: 'taiwan', from: 100.2, to: 110.7 },
    // H I said līng flat → they heard yī
    { type: 'board', from: 110.76, to: 121.0, items: [
      { k: 'text', text: 'I said: līng (flat)', emph: 'līng', emphAt: 112.6, size: 96, x: 540, y: 400, at: 111.72 },
      { k: 'text', text: 'They heard: yī', emph: 'yī', emphAt: 115.08, size: 96, x: 540, y: 600, at: 115.08 },
      { k: 'text', text: '= 1', size: 150, x: 540, y: 830, at: 120.12, pop: .6 },
    ] },
    // J the line: 買 mǎi (buy) flips to 賣 mài (sell) (source/flip.html)
    { type: 'overlay', layer: 'over', media: 'flip', from: 148.72, to: 153.0 },
    // K the game
    { type: 'board', from: 157.68, to: 161.5, items: [
      { k: 'logo', logo: LOGO, s: 220, x: 540, y: 420, at: 157.92 },
      { k: 'text', text: 'FlappyTone', size: 110, x: 540, y: 690, at: 159.28 },
    ] },
    // L CTA
    { type: 'comment', layer: 'over', from: 184.48, y: 1480, placeholder: 'Add a comment…', typed: 'TONES',
      clickAt: 184.9, typeFrom: 185.12, typeTo: 185.52, sendAt: 186.0, button: 'Post' },
  ],

  // gameplay over "fly a bird through tunnels shaped like tones... that way" (clip: mā flat, then má rising gate)
  broll: [
    { media: 'flight', from: 161.52, to: 167.85, offset: 1.2, zoom: .03 },
  ],

  music: { mute: true },
  sfx: { swish: 0, accents: 0, extra: [[4.32, 'thud', -6], [55.59, 'pop', -8], [58.31, 'thud', -6], [120.12, 'thud', -6], [150.24, 'pop', -8]] },

  captions: {
    replace: [
      ['seven eleven.', '7-Eleven.'], ['at7-Eleven', 'at 7-Eleven'], ['is302.', 'is 302.'],
      ['clerical confident', 'clerk all confident'], ['San', 'sān'], ['Lin', 'līng'], ['Uh', 'èr'],
      ['as lean,', 'as līng,'], ['lean,', 'líng,'], ['ling,', 'līng,'], ['one e', 'one, yī,'], ['middle e', 'middle "ī"'],
      ['Comment tones', 'Comment TONES'],
    ],
    emph: ['tone', 'package', '302.', 'wrong.', 'rises,', 'flat.', 'one.', 'tones', 'vowels', 'different', 'TONES'],
    hide: [[2.72, 6.7], [148.72, 151.5]],
  },
};
