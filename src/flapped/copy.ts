/**
 * Every line the Flapped story shows (brief 64). Mirrors Pierre's copy sheet
 * in the vault (`Briefs/Flapped copy sheet.md`): change a line there first,
 * then here. Tones always read "first tone" … "fourth tone" (`toneName`).
 */
import type { Tone } from "../game/gates.ts";
import { toneName } from "../site/toneNames.ts";
import type { DayPeriod } from "./stats.ts";

export const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"] as const;
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** "2026-09-28" → "September". */
export function monthName(day: string): string {
  const m = Number(day.slice(5, 7));
  return MONTHS[m - 1] ?? "the start";
}

const n = (v: number) => v.toLocaleString("en-US");

export const copy = {
  title: (year: number) => `Your ${year}, Flapped`,
  subtitle: "Your year in tones.",
  madeFor: (name: string) => `Made for ${name}`,
  sound: "Turn your sound on 🔊",
  start: "Tap to start",
  example: "Example story · not your stats",

  runsTitle: "You flew",
  runsUnit: (runs: number) => (runs === 1 ? "time." : "times."),
  runsLine(runs: number): string {
    if (runs < 10) return "Every flight counts. Seriously!";
    if (runs < 50) return "That's a lot of yelling at a bird.";
    return "Okay, you're officially a frequent flyer.";
  },

  gatesUnit: "gates cleared.",
  gatesLine: (gates: number) => `That's ${n(gates)} tones you said out loud. Your neighbours know.`,

  wordsTitle: "You discovered",
  wordsUnit: (words: number) => (words === 1 ? "Mandarin word." : "Mandarin words."),
  wordsLine: "Each one in your own voice.",

  weekdayTitle: "Your favourite day to fly:",
  weekdayLine: [
    "Starting the week strong!",
    "Tuesdays are for tones.",
    "Midweek practice. Love it.",
    "Almost weekend, still flying.",
    "Friday night tones? Respect.",
    "Weekend warrior!",
    "Sunday practice. That's dedication.",
  ] as const,

  streakTitle: "Your longest streak:",
  streakUnit: (days: number) => (days === 1 ? "day." : "days in a row."),
  streakLine(days: number): string {
    if (days <= 1) return "Every streak starts with day one.";
    if (days < 7) return "You're building a habit!";
    return "A whole week. That's a habit now!";
  },

  guessQuestion: "Quick question: which tone did you nail the most?",
  guessRight: (tone: Tone, pct: number) => ({ lead: "You know yourself!", line: `Your ${toneName(tone)} hit ${pct}%.` }),
  guessWrong: (tone: Tone, pct: number) => ({ lead: "Plot twist!", line: `It was your ${toneName(tone)}: ${pct}%.` }),

  bossTitle: "Your next boss fight:",
  bossTone: (tone: Tone) => `the ${toneName(tone)}.`,
  bossLine: (pct: number) => `${pct}% right now. That's where 2027 gets fun.`,

  improvedTitle: "Most improved:",
  improvedTone: (tone: Tone) => `your ${toneName(tone)}.`,
  improvedLine: (delta: number, sinceDay: string) => `+${delta} points since ${monthName(sinceDay)}. That's real progress!`,

  timeOfDay: {
    morning: "Early bird. Literally.",
    afternoon: "An afternoon flyer.",
    evening: "An evening flyer.",
    night: "A night owl… in a bird game.",
  } satisfies Record<DayPeriod, string>,
  timeLine: (hour: number) => `Most of your runs were around ${hourLabel(hour)}.`,

  shapeTitle: (tone: Tone, sinceDay: string) => `Your ${toneName(tone)}: ${monthName(sinceDay)} vs now.`,
  shapeLine(closer: number | null): string {
    if (closer !== null && closer >= 5) return `${closer}% closer to our native speaker.`;
    return "Steady as a rock. Keep flying it.";
  },
  shapeLegend: { then: "Then", now: "Now", jane: "Our native speaker" },

  earlyBirdTitle: "You're one of the first EarlyBirds. 🐣",
  earlyBirdLine: "Thank you for believing in this little bird so early. It really means a lot!",

  noteHello: "Hey, it's Pierre!",
  noteBody: "I build FlappyTone from Toucheng, Taiwan. Thank you for practising your tones with my little bird. I really hope it helps! Wishing you all the best for 2027, may this be the year where you finally ace those tones!",
  noteAsk: "Tell me what I should build in 2027, I read everything.",
  replyOpen: "✍️ Write back to Pierre",
  replyTitle: "Write back to Pierre",
  replyQuestion: "What should I build in 2027? Or just say hi.",
  replyPlaceholder: "Anything, short is fine",
  replySend: "Send to Pierre",
  replySending: "Sending…",
  replyThanks: "Thank you! I read every one of these myself.",
  replyFailed: "Couldn't send that. Check your connection and try again.",

  // ---- Taiwan moments (round 3). Places are real; the birds are not.
  place: {
    intro: "Taiwan",
    runs: "Taipei Bridge, rush hour",
    gates: "High Speed Rail, Taipei → Kaohsiung",
    words: "Your corner tea shop",
    streak: "Temple roof, Lukang",
    guess: "Raohe Night Market, Taipei",
    improved: "Grandma's, Lunar New Year",
    note: "Toucheng, Yilan",
    lantern: "Pingxi, New Taipei",
    trash: "Your street, 9 pm",
    end: "Taipei 101, New Year's Eve",
    taroko: "Taroko Gorge, Hualien",
    alishan: "Alishan, Chiayi",
    "tea-terraces": "Tea hills, Taiwan",
    morning: "Alishan sunrise",
    afternoon: "Taipei 101",
    evening: "Shilin Night Market",
    night: "Taipei, late night",
  } as Record<string, string>,

  bobaPrompt: "Tap to drop your words in 👆",
  bobaDone: "Your year in words. Extra pearls, of course.",
  guessStall: "Pick a prize!",
  bossPrompt: "Tap to fight! 👊",
  bossHit: ["加油!", "Pow!", "-3", "Hai-ya!", "Bam!", "-5", "Wah!"] as readonly string[],
  bossDone: "Still standing. Round two: 2027.",
  envelopePrompt: "You got a red envelope. Tap to open it 🧧",
  envelopeInside: (delta: number) => `+${delta}`,
  envelopeUnit: "points",
  trashTitle: "Leave it in 2026.",
  trashSub: "Hear Für Elise? That's the garbage truck. Run out and throw away what you're done with.",
  trashBags: [
    "Being shy to speak",
    "Flat robot tones",
    "Skipping practice",
    "Mixing up my second and third tones",
  ] as readonly string[],
  trashPrompt: "Tap to throw it in 👆",
  trashDone: "Bye bye! 掰掰!",
  trashSign: "清潔隊",

  lanternTitle: "Make a wish for 2027.",
  lanternSub: "In Pingxi, people write wishes on sky lanterns and let them fly.",
  lanternWishes: (boss: Tone | null) =>
    [
      boss ? `Beat my ${toneName(boss)}` : "Nail all four tones",
      "Order bubble tea in Mandarin",
      "Chat with a taxi driver",
      "Fly every single day",
    ] as const,
  lanternRelease: "Tap to let it fly 👆",
  lanternDone: "Up it goes. See you in 2027!",
  fireworksHint: "Tap the sky 🎆",

  shareTitle: (year: number) => `Your ${year}, Flapped`,
  endTitle: "That was your year. Now make the next one louder.",
  endTitleNamed: (name: string) => `That was your year, ${name}. Now make the next one louder.`,
  play: "Play now",
  shareYear: "Share my year",
  pause: "Pause",
  resume: "Play",
  share: "Share it",
  save: "Save image",
  replay: "Watch again",
  close: "Close",
  cardFooter: "How do your tones fly? flappytone.com",
  shareText: (year: number) => `My ${year} in Mandarin tones, Flapped 🐦 How do yours fly?`,

  miniRunsLine: "Short and sweet!",
  miniEndTitle: "Make 2027 bigger.",
  miniEndTitleNamed: (name: string) => `${name}, make 2027 bigger.`,
  miniEndLine: "A few runs a week and next year's Flapped will be way bigger.",

  exampleEndTitle: "Want yours?",
  exampleEndLine: "Make a free account and start flying.",
  exampleEndCta: "Make mine",
} as const;

/** 23 → "11pm", 0 → "midnight", 12 → "noon". */
export function hourLabel(hour: number): string {
  if (hour === 0) return "midnight";
  if (hour === 12) return "noon";
  return hour < 12 ? `${hour}am` : `${hour - 12}pm`;
}
