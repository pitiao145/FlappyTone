// Short: "Did I actually improve my tones this year?": ToneMaster's real Flapped story, then watch your own.
// Paper-only (no take). Times are plain seconds.
// intro.mp4 = source/intro.html (round 1: the question hook, the real September fourth-tone line).
// story.mp4 = the story captured frame by frame on a virtual clock (source/capture-story.js) with ToneMaster's
// real rows; round 1 slowed the interactive slides and shows a ripple on each tap. Dropped: favourite day,
// streak, time of day, EarlyBird, the note.
// Round 2: the Flapped title, runs and gates hold longer. Music: Neon (engine bed, no rights), its full
// section (c = 92.3 s in the file) lands on the most-improved reveal at ~40.5 s: offset 92.3 - 40.5 = 51.8.
// Story times (reel): Flapped intro 3.4 · runs 5.8 · gates 10.3 · words 15.1 · guess 23.4 · boss 30.4
// · improved 38.6 · shape 44.1 · trash 48.1 · lantern 56.8 · share 64.8 · CTA 68.93.
window.SPEC = {
  title: 'Flapped · Did I actually improve my tones?',
  silent: true,
  duration: 73.43,
  media: {
    intro: { src: 'assets/intro.mp4', width: 1080 },
    story: { src: 'assets/story.mp4', width: 1080 },
    cta: { src: 'assets/cta.mp4', width: 1080 },
  },
  layout: { keys: [[0, 1920]] },
  scenes: [
    { type: 'overlay', layer: 'over', media: 'intro', from: 0, to: 3.4 },
    { type: 'overlay', layer: 'over', media: 'story', from: 3.4, to: 68.93 },
    { type: 'overlay', layer: 'over', media: 'cta', from: 68.93, to: 73.43 },
  ],
  music: { mute: false, bed: 'neon', offset: 51.8 },   // round 2: Pierre asked for royalty-free music (PROJECT.md says none by default)
  // Round 3 (Pierre: "quieter music, keep the original sound effects"): the story's own sounds, recorded on the
  // capture's clock (source/capture-story.js: pops, Für Elise, native-speaker clips ma1b/ma2/ma4b from
  // fixtures/clips/verify), cut like the frames, compressed; round 4: synth +12 dB so Für Elise reads. Levelled to -16 LUFS; the bed sits 24 dB under it.
  sfx: { files: [{ at: 3.4, src: 'assets/story-audio-v5.wav', gain: 0 }] },
  mix: { music: -40 },
};
