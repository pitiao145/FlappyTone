// Reel 4 · Locals rarely start in English (Taiwan life). Script: vault "Storytelling campaign Dec 2026" → Reel scripts → Reel 4.
// All times are SOURCE seconds of the raw take (assets/words-scribe.json, files/words.md).
// One continuous take, indoors, spoken slates "One".."Thirteen" (some unheard by Parakeet), retakes of lines 6, 7 and 13.
//
// Beats (seam: 980 split, 0 full camera). Components are timed in SHORT seconds (τ) from their start: recapture after a cut change.
//  A   18.5  hook "In Taiwan, people rarely start... not their problem" + lines 1-2 (confidence)   split  (hook.html)
//  B   54.0  lines 3-5 "I'm the foreigner here... my responsibility... the hospital"             full camera
//  C  100.1  line 6 check-in in Mandarin: all good, no allergies, phone number                 split  (checkin.html)
//  D  120.2  line 7 "the doctor told me I had a serious knee injury"                            split  (serious.html)
//  E  129.1  line 8 "so many questions... what's wrong with my knee... in English"             split  (questions.html)
//  F  142.2  line 9 doctor asks the nurse "how do you say that in English?" "I don't know"     split  (nurse.html)
//  G  160.0  lines 10-11 "no one said anything... that's on me. I need to learn the language"  full camera
//  H  175.6  line 12 "the hardest part... the tones"                                           split  (tones.html)
//  I  196.6  line 13 "a game to train the tones with my voice"                                 B-roll gameplay (promo-run)
//  J  199.3  "so that this doesn't ever happen again" + CTA "Comment ME or THEM. Whose job is it?" full camera + cta.html
window.SPEC = {
  title: 'Reel 4 · Locals rarely start in English',
  media: {
    hook: { src: 'assets/hook.mov', width: 1080, alpha: true },
    checkin: { src: 'assets/checkin.mov', width: 1080, alpha: true },
    serious: { src: 'assets/serious.mov', width: 1080, alpha: true },
    questions: { src: 'assets/questions.mov', width: 1080, alpha: true },
    nurse: { src: 'assets/nurse.mov', width: 1080, alpha: true },
    tones: { src: 'assets/tones.mov', width: 1080, alpha: true },
    cta: { src: 'assets/cta.mov', width: 1080, alpha: true },
    game: { src: 'assets/gameplay.mp4', width: 1080, fill: true },
  },
  cam: { crop: [0, 0, 1080, 1920], eyes: [627, 651] },   // face detected on this take
  // Only the slates, false starts and the earlier tries. Pauses and walk-aways are cut by the voice detector in prepare.
  cut: [
    [0, 18.5],          // before the hook
    [24.4, 27.7],       // slate "One"
    [33.3, 35.95],       // slate "Two"
    [39.6, 53.98],       // "Three", "Stop", "Three"
    [65.2, 100.05],      // line 6 tries 1 and 2 (keep try 3) + "Six", "Again, six"
    [107.6, 120.2],     // "Seven" + false start "But then I went into the" + "again. Seven"
    [126.5, 129.05],     // slate "Eight"
    [138.5, 142.15],    // slate "Nine"
    [165.5, 169.0],    // slate "Eleven"
    [181.5, 194.6],     // line 13 try 1 ("...to train the tones.") + "Again. 13"
    [211.0, 999],       // tail
  ],

  // Round 1 (Pierre): the camera card takes more room (seam 980, was the style's 1160)
  layout: { seam: 980, keys: [
    [0, 980],          // A hook + lines 1-2
    [53.98, 0],         // B full camera
    [100.05, 980],      // C-F hospital
    [160.0, 0],         // G full camera
    [175.62, 980],      // H tones
    [199.3, 0],         // J full camera + CTA
  ] },
  zoom: { keys: [[0, 1],
    [57.4, 1.08, 400], [59.6, 1, 400],        // "my responsibility"
    [169.3, 1.08, 400], [172.6, 1, 400],      // "that's on me"
  ] },

  actors: [],

  scenes: [
    { type: 'overlay', layer: 'over', media: 'hook', from: 18.5, to: 53.98 },
    { type: 'overlay', layer: 'over', media: 'checkin', from: 100.05, to: 120.2 },
    { type: 'overlay', layer: 'over', media: 'serious', from: 120.2, to: 129.05 },
    { type: 'overlay', layer: 'over', media: 'questions', from: 129.05, to: 142.15 },
    { type: 'overlay', layer: 'over', media: 'nurse', from: 142.15, to: 160.0 },
    { type: 'overlay', layer: 'over', media: 'tones', from: 175.62, to: 196.56 },   // round 2: longer on the tones
    { type: 'overlay', layer: 'over', media: 'cta', from: 205.92, to: 999 },
  ],

  // gameplay on "train the tones with my voice" (the bird flies the first-tone corridor). Round 2: starts on "train", not "a game"
  broll: [
    { media: 'game', from: 196.56, to: 199.3, offset: 2.0, zoom: .03 },
  ],

  music: { mute: true },
  sfx: { swish: 0, accents: 0, extra: [[22.77, 'thud', -6], [123.76, 'pop', -8], [178.98, 'pop', -8]] },

  captions: {
    replace: [['problem.1.', 'problem.'], ['knee.11.', 'knee.']],
    emph: ['problem.', 'confidence', 'foreigner', 'responsibility', 'serious', 'English.', 'me.', 'tones.', 'voice.'],
    hide: [[205.9, 999]],   // the ME / THEM board carries the CTA
  },
};
