/**
 * Product identity and marketing copy, in one object.
 *
 * The landing page renders from here rather than hard-coding strings, so a
 * re-brand is this file plus `src/ui/tokens.css`. In-game microcopy stays where
 * it is used — this is the marketing surface, not an i18n layer.
 *
 * These cannot read TypeScript and must be edited by hand alongside a rename
 * here:
 *   - `index.html`               — <title>, apple-mobile-web-app-title, the
 *                                  description, the OG copy and the JSON-LD
 *   - `public/manifest.webmanifest` — name, short_name, description
 *   - `public/robots.txt`        — the Sitemap: URL
 *   - `public/sitemap.xml`       — the <loc>, and `lastmod` (a real date, never
 *                                  regenerated per deploy — see
 *                                  docs/SEO_PRERENDER_BRIEF.md)
 *   - `public/icons/`            — regenerate with `npm run make-icons`
 *
 * The landing page's body copy is *not* on that list: `src/dev/prerender.ts`
 * renders `Landing` itself at build time and writes the markup into
 * `index.html`, so the crawlable HTML *is* the page rather than a copy of it.
 */

export interface LandingSection {
  /** Anchor target; also the nav link's href. */
  id: string;
  /** Section heading. */
  title: string;
  /** Shown in the nav bar when `inNav`; kept short. */
  navLabel?: string;
  inNav?: boolean;
}

export const brand = {
  name: "FlappyTone",
  shortName: "FlappyTone",
  /** PRD §8 requires this to be visible before the mic is ever requested. */
  requirement: "Needs a microphone and a quiet room.",

  /** The Try it now end screen (the real game-over, demo variant). */
  demoGameOver: {
    /**
     * The card's title, from this run's weakest heard tone. At or above
     * `strongPct` it reads as praise; `titleAny` when no tone was heard.
     * `name` is the public tone name ("third tone", `site/toneNames.ts`),
     * never "Tone 3".
     */
    strongPct: 80,
    title: (name: string, pct: number) => `${name[0].toUpperCase()}${name.slice(1)}: ${pct}% accuracy. Keep it climbing.`,
    titleStrong: (name: string, pct: number) => `Strong start! Your lowest is the ${name}, at ${pct}% accuracy.`,
    titleAny: "Keep your tones climbing.",
    /**
     * What a free account gives. `runs` is the free tier's daily runs. Since
     * brief 50 the demo's rounds are parked in the browser and a new account
     * imports them (`src/lib/demoRuns.ts`, `src/data/demoImport.ts`).
     */
    perks: (runs: number) => [
      "Save every run from now on",
      "See which tone to practise next",
      `Free, ${runs} runs a day, no card`,
    ],
    signup: "Save my progress, improve my tones",
    /** Over the score card's tone tiles: round 1, then the total from round 2. */
    tonesLabel: "Tone accuracy this run",
    tonesTotalLabel: (rounds: number) => `Tone accuracy, all ${rounds} rounds`,
    /** Under a total tile: this round's own accuracy for that tone. */
    toneThisRound: (pct: number) => `this\u00a0round ${pct}%`,
    /**
     * The demo's free rounds per page load (brief 50 follow-up, Pierre
     * 17 Nov 2026). The last round has no retry, only the signup.
     */
    freeRounds: 3,
    /** Over the round slots on the score card. "Demo", not "free": the account is free too. */
    roundsLabel: (played: number, of: number) => `Demo round ${played} of ${of}`,
    /** The retry button: before the last round, then into it. */
    retry: "Play round 2",
    lastRetry: "Play your last round",
    /** Beside the retry after a classic round: the next round flies Tone Pairs (brief 50 follow-up). */
    pairs: "Too easy? Try tone pairs",
    /** From round 2: the title sells keeping the player's own rounds. */
    keepTitle: (rounds: number, best: number) =>
      `${rounds} rounds${best > 0 ? `, best ${best.toLocaleString("en-US")}` : ""}. Sign up to keep them.`,
    /** The last free round. */
    lastTitle: (rounds: number) => `That was your last demo round. Sign up free to keep all ${rounds}.`,
    signupMore: "Sign up to keep playing",
    /** Under the button on the last round. True: parked rounds expire after 24 h (`demoRuns.ts`). */
    lossLine: "Without an account, these rounds are gone in 24 hours.",
  },
  /** Play home's one-time line after a new account imported its demo rounds (brief 50). */
  demoSaved: {
    label: "Saved",
    line: (n: number) => `Your ${n} demo ${n === 1 ? "round is" : "rounds are"} saved.`,
    link: "See Progress",
  },

  /** The site nav's button: the no-signup demo overlay (signed-in players see "Play"). */
  navTry: "Try it free",

  /** The two teaser cards directly under the hero: Play vs. Visualise. */
  heroCards: {
    play: {
      eyebrow: "For practice",
      title: "Fly through corridors with your voice",
      body: "Fly through gates shaped like tone contours. Ace the pitch, clear the gate. This builds muscle memory without you even thinking about it.",
      cta: "Play the game",
    },
    visualise: {
      eyebrow: "For understanding",
      title: "Visualiser: understand how to use your voice",
      body: "No gates, no score. Watch your voice trace the tone shape in real time against a native speaker's. Wait for the \"aha!\" moment and then go try out the game!",
      cta: "Try the visualiser",
    },
  },

  /** "Why this works" — text only, no image, sits above the visualiser section. */
  whyThisWorks: {
    eyebrow: "How this works",
    title: "Imagine seeing your pitch as you speak it.",
    body: "mā, má, mǎ, mà trace four different pitch shapes every time a native speaker says them, that's literally what the tone marks are. Once you make that audio-to-visual connection, tones get a lot more approachable. Watching the shape as you speak trains your voice to actually produce the right pitch changes, and it doesn't take long before you start recognizing tones by ear too, without even trying.\n" +
      "This runs on nothing but pitch-detection math in your browser. No model, no upload, no AI.",
  },

  /** Subhead + lead-in above the four tone cards. */
  toneDataTitle: "Trained on the voice of a native Mandarin speaker from Taiwan",

  /** The line about Jane, with "Jane's Mandarin" linked. Placeholder copy, to be edited. */
  jane: {
    before: "Jane is also the founder of ",
    linkText: "Jane's Mandarin",
    after: ", where she helps heritage learners reconnect with their roots through Taiwanese Mandarin.",
    href: "https://janesmandarin.com/",
  },

  /**
   * The four tones, as the landing page names them.
   *
   * `TONE_INFO` in `src/game/gates.ts` reads this rather than owning it: the
   * prerender may import only `src/brand.ts` (it is data → HTML, never the game
   * engine), and one copy is better than two that can drift apart.
   */
  tones: {
    1: { pinyin: "mā", hanzi: "媽", cue: "say it flat and high" },
    2: { pinyin: "má", hanzi: "麻", cue: "start mid, slide up" },
    3: { pinyin: "mǎ", hanzi: "馬", cue: "dip low, then rise" },
    4: { pinyin: "mà", hanzi: "罵", cue: "drop sharply top to bottom" },
  },

  /** "Why this isn't textbook practice" — problem framing, sits between
   *  how-it-works and the visualiser deep-dive. */
  notTextbook: {
    eyebrow: "Not another textbook drill",
    title: "You don't study tones. You feel them.",
    body: "Most tone practice is a chart and a list of rules: memorize the shape, repeat the syllable, move on. It doesn't stick. Seeing the tone as you speak it, and watching your own voice trace the shape in real time, builds a mental image most people never get from a textbook. It doesn't really feel like practicing, but you're building muscle memory the whole time.",
    quote: "“Really cool. I have been here for three years and my tones are shit! This is really great.”",
    quoteAttribution: "— r/taiwan",
  },

  /** Tone Pairs, live and player-reachable: real two-syllable words. */
  tonePairs: {
    eyebrow: "Now live",
    title: "Real two-syllable words, not just single tones",
    body: "Most tone trainers stop at one syllable. FlappyTone doesn't. Tone Pairs mode flies real two-syllable words, 好玩, 以前, and 240+ more, with a corridor shaped from the exact recording, sandhi and all. Shuffle across every combo, or drill the one that keeps beating you.",
    cta: "Try Tone Pairs",
    quote: "“Tone pairs are what I need most, 3-3 still gets me.”",
    quoteAttribution: "— an early tester",
  },

  /** Modes and settings, now that there are enough of them to be worth listing. */
  options: {
    eyebrow: "Your game, your way",
    title: "Pick how you practise",
    body: "Same voice-controlled bird, shaped around where you are with the tones.",
    modesTitle: "Game modes",
    modes: [
      { title: "Classic", body: "A scored run of random words. Hearts, combos, and a difficulty that climbs." },
      { title: "Tone Drill", body: "Choose one tone and fly it again and again until it sticks." },
      { title: "Learn", body: "Hum along with the demo's shape. A gentle way to meet each tone." },
      { title: "Tone Pairs", body: "Two-syllable words, shuffled or drilled one combo at a time." },
    ],
    settingsTitle: "Settings",
    settings: [
      {
        title: "Speech style",
        choices: "Standard · Spoken",
        body: "Standard is slow, clear, textbook-style pronunciation. Spoken is a bit faster, the way people really talk.",
      },
      {
        title: "Words",
        choices: "Beginner · Intermediate",
        body: "Beginner flies single syllables. Intermediate mixes in two-syllable pairs.",
      },
      {
        title: "Tunnel width",
        choices: "Extra narrow · Narrow · Normal · Wide",
        body: "Make the corridor forgiving while a tone is new, or demanding once it isn't.",
      },
    ],
    cta: "Try it",
  },

  /** Weekly leaderboard. */
  leaderboard: {
    eyebrow: "Compete",
    title: "A real leaderboard, week, month, or all-time",
    body: "Sign up free and every run counts toward your rank. See where you stand this week, this month, or against everyone who's ever played, and come back to defend your spot.",
    cta: "See the board",
  },

  /** Free vs Pro, pulled from live tier limits so it can't drift. */
  pricing: {
    eyebrow: "Free to play",
    title: "Free to start, one-time to go further",
    quote: "“I can not continue studying Chinese without this app. I depend on it so much.”",
    quoteAttribution: "— EarlyBird player, over email",
    free: {
      label: "Free",
      cta: "Start free",
    },
    pro: {
      label: "Pro",
      cta: "Go Pro",
      launch: "Launch price until 31 Dec",
      value: "450+ words, 240+ tone pairs, every TOCFL level.",
      payOnce: "Pay once. No subscription.",
    },
  },

  faq: [
    {
      q: "Does this teach me to speak naturally?",
      a: "No. It's built for muscle memory on the four tones, not fluency. Words are pronounced clearly and a bit exaggerated on purpose, that's what makes the shape learnable.",
    },
    {
      q: "Is this AI?",
      a: "No generative AI anywhere. Your voice never leaves your device, it's just pitch-detection math running in the browser.",
    },
    {
      q: "Is this exam prep for TOCFL or HSK?",
      a: "No. Words are picked using the TOCFL beginner lists because they're a good, real answer to what to learn first, not because this trains you for a test. This is about pronunciation, not certification.",
    },
    {
      q: "Why Taiwan pronunciation and not Beijing?",
      a: "That's the only accent recorded so far. Regional variation in tone contours is real, more accents are on the roadmap.",
    },
    {
      q: "What are tone pairs?",
      a: "Real two-syllable words, not single syllables drilled in isolation. The corridor shape comes straight from the recording, sandhi included.",
    },
    {
      q: "Do I need an account?",
      a: "Not to try it: a short round runs right on this page, no signup. To keep playing you make a free account in a few seconds with your email. It saves your progress across devices and gets you on the leaderboard. The tone test and tone visualizer need no account.",
    },
    {
      q: "Is there a mobile app?",
      a: "Not yet. Add FlappyTone to your home screen for full screen play without the URL bar. iPhone or iPad (Safari or Chrome): open this page, tap Share, then Add to Home Screen. Android: open this page in Chrome, tap ⋮, then Install app.",
    },
  ],

  visualiser: {
    eyebrow: "The other half of the app",
    title: "Understand how to use your voice",
    body: "Say mǎ ten times in a row and watch every attempt stack on the target shape. No score, no pressure, no gate to clear. Helps you understand how to voice each tone properly.",
    cta: "Sign up and try the full visualiser",
    imageCaption: "mǎ, average pronunciation of a native Taiwanese speaker",
  },

  /** Footer credit for the reference clips. Jane recorded them; say so. */
  attribution:
    "Reference audio: Jane, a native Taiwanese speaker, used with permission.",

  /**
   * Footer content beyond the attribution line above: a brand blurb, a
   * built-by line, and the Connect column of external links. See
   * `docs/_archive/redesign/footer-template.tsx` for the layout this was adapted from
   * — that file explains what was deliberately dropped (no legal/newsletter
   * columns; FlappyTone has neither yet).
   */
  footer: {
    blurb: "A tiny voice-controlled game for practicing Mandarin tones.",
    builtByPrefix: "Built while 🏄 by",
    learnHeading: "Learn & tools",
    socialHeading: "Socials",
    connectHeading: "Connect",
    social: [
      { href: "https://x.com/pierreBuildsDev", label: "Follow on X", external: true, icon: "x" },
      { href: "https://www.instagram.com/flappytone/", label: "Instagram", external: true, icon: "instagram" },
      { href: "https://www.tiktok.com/@flappytone", label: "TikTok", external: true, icon: "tiktok" },
    ],
    connect: [
      { href: "https://pierrebuilds.dev", label: "pierrebuilds.dev", external: true, icon: "web" },
      {
        href: "https://www.buymeacoffee.com/pierrebuilds",
        label: "Buy me a bubble tea",
        external: true,
        icon: "coffee",
      },
      { href: "mailto:pierre@pierrebuilds.dev", label: "pierre@pierrebuilds.dev", external: false, icon: "mail" },
      { href: "https://peerpush.com/p/flappytone", label: "PeerPush", external: true, icon: "web" },
    ],
  },

  /** In DOM order as they appear on the landing page (`src/ui/landing/SkyLanding.tsx`).
   *  The site pages' Nav renders the `inNav` entries as `/#id` links in this
   *  order, so a section moved or renamed on the page has to change here too. */
  sections: [
    { id: "top", title: "FlappyTone" },
    { id: "demo", title: "Try it now" },
    { id: "how-it-works", title: "How it works", navLabel: "How it works", inNav: true },
    { id: "real-speech", title: "Based on real speech, not the textbook", navLabel: "Real speech" },
    { id: "visualiser", title: "Tone visualiser", navLabel: "Visualiser", inNav: true },
    { id: "progress", title: "Watch your tones improve", navLabel: "Track progress", inNav: true },
    { id: "tone-pairs", title: "Tone pairs", navLabel: "Tone pairs" },
    { id: "options", title: "Game modes and settings" },
    { id: "leaderboard", title: "Leaderboard", navLabel: "Leaderboard" },
    { id: "pricing", title: "Free to start, one-time to go further", navLabel: "Pricing", inNav: true },
    { id: "faq", title: "Questions" },
    { id: "founder", title: "Made by a Mandarin learner" },
  ] as LandingSection[],
  /**
   * The landing page's own lines (`src/ui/landing/SkyLanding.tsx`). Titles,
   * lists and quotes it shares with the rest of the site stay in their own
   * fields above; these are the shorter bodies the Sky design uses.
   */
  landing: {
    /**
     * The page's `h1`. Catchy on purpose, not the search phrase: the `<title>`
     * (index.html, routes.ts) carries the keywords. Never the brand name: a
     * brand-name `h1` is part of what got the sibling project deindexed.
     */
    headline: "Finally nail the Mandarin tones.",
    /** After the headline, in the beak orange. */
    headlineAccent: "Fast.",
    lede: "Your voice flies a bird through tunnels shaped like each tone. Play a few minutes a day and watch your tone scores climb fast.",
    /** The hero's one action: the demo overlay, no account. */
    tryCta: "Try it now, no signup",
    /** On the hero clip, on hover: it opens the same demo. */
    videoCta: "Try it",
    /** Under it, for returning players: /app (the auth screen). */
    login: "Already playing? Log in",
    privacy: "Needs a microphone and a quiet room. Your voice stays on your device: no upload, no AI.",
    why: [
      "mā, má, mǎ, mà trace four different pitch shapes. That is all a tone mark is.",
      "See the shape as you speak and your voice learns to make it. Your ear soon follows.",
    ],
    tunnels:
      "Each tunnel is the tone of the word you hear, cut from a real recording of a native speaker. Pick a word to see its gate.",
    realSpeech:
      "450+ recorded words in Traditional characters and Taiwan pronunciation, in TOCFL order, so the first words are the useful ones. A shape that differs from your textbook is a real accent, not a bug.",
    averages: "The bold line is the average. The faint lines are every real take.",
    notTextbook:
      "Most tone practice is a chart and rules to memorize, and it doesn't stick. Watching your own voice trace the shape gives you the picture a textbook never does.",
    visualiser: "Say mǎ ten times and watch every try stack on the target shape. No score, no pressure.",
    /** The Progress section (`src/ui/landing/ProgressSection.tsx`). No name for the native speaker. */
    progress: {
      title: "Watch your tones improve",
      lede: "Every run is saved, so you see which tones improve and which still need work.",
      shape: {
        title: "Your curve over a native speaker's",
        body: "Your average shape for each tone and tone pair, next to how it looked weeks or months ago.",
        alt: "Screen recording of the tone evolution view, example data. The third tone's native average is drawn with the player's shape this week and from 1, 2, 4 and 8 weeks before: the player's line gets closer to the native curve each time.",
      },
      accuracy: {
        title: "Find your weakest tone",
        body: "Your hit rate for every tone and pair, over your last 5 runs, last 50 or all time.",
        tier: "Your last 5 runs are free.",
        alt: "Accuracy per tone over every run, example data: first tone 86 percent, second 74, third 62, fourth 81, then three tone pairs. Buttons switch between the last 5 runs, last 50 runs and all time.",
      },
      trend: {
        title: "See the line climb",
        body: "Accuracy for one tone or pair, day by day. Proof the practice works.",
        alt: "Line chart of first tone accuracy by day over about four weeks, example data, climbing from under 70 percent to over 90.",
      },
    },
    /**
     * "How it works": the coach loop (`src/ui/landing/CoachLoop.tsx`).
     * Screens are demo data (brief 60's email shots). Tone names in words.
     */
    coachLoop: {
      title: "How it works: a coach in every run",
      lede: "Play, fix one tone, play again. Your coach closes the loop.",
      steps: [
        {
          title: "Play",
          body: "Your voice flies the bird through tunnels shaped like each tone.",
          img: "/lp/coach/0-play.webp",
          w: 540,
          h: 1176,
          alt: "A run in the game: the bird flies at a corridor shaped like the third tone.",
        },
        {
          title: "Your coach spots the tone that needs work",
          body: "After the run it names one habit, like “third tone: it doesn't go low enough”.",
          img: "/lp/coach/1-coach-tab.webp",
          w: 540,
          h: 1169,
          alt: "The Coach tab: fix next, third tone doesn't go low enough, with a Start the fix button and each tone's habit over time.",
        },
        {
          title: "Practise with instant feedback",
          body: "Hear the word, say it, and see which part of the tone landed: start, dip or rise.",
          img: "/lp/coach/3-practise.webp",
          w: 540,
          h: 1169,
          alt: "Coach practise: hear 好 hǎo, say it, and the start, dip and rise each get a check.",
        },
        {
          title: "Play again and see your progress",
          body: "Fly a run to check the fix held. When the habit is gone, the coach says so.",
          img: "/lp/coach/4-practise-done.webp",
          w: 540,
          h: 1169,
          alt: "Coach tab after practice: Play a run so the coach checks the fix holds. Below, habits over time: second and fourth tone fixed, third tone up from 41% to 55%.",
        },
      ],
    },
    pairsTitle: "Level up to tone pairs when you're ready",
    pairs: "Once single tones feel easy, Tone Pairs flies two syllables at a time: 好玩, 以前 and 240+ more. Each corridor comes from the exact recording, sandhi and all.",
    leaderboard: "Sign up free and every run counts. This week, this month or all-time.",
    founder: [
      "I'm Pierre, and I'm learning Mandarin too.",
      "I realised I learn far better with visuals than with audio alone, so I built a way to see the tones, not just hear them. Every word is recorded by a native speaker from Taiwan. Questions or ideas? Write to me.",
    ],
  },
} as const;
