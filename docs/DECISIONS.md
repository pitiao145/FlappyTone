# Design decisions

A log of *why*, for decisions whose reasoning would otherwise be lost. CLAUDE.md
(hard rules) and ARCHITECTURE.md (how the system works) state the rules that
follow from these; this file is where you look when a
rule seems arbitrary and you want the incident or measurement behind it.
Newest first within each section. Don't add an entry for something that's
just "what the code does" — only for a decision that overturned an earlier
approach, or where the obvious-looking alternative was tried and failed.

## Backend, accounts & persistence

### Targeted notes: chosen from Supabase, shown once, no offers (8 Nov 2026, brief 36)

The account-switch case (brief 34) left one player who hit a real bug on a
second account. Pierre wanted to say sorry and ask one question, to that
player only, without a generic broadcast tool.

Decided (Pierre):

- **Who gets a note and what it says comes from Supabase data only, never
  PostHog.** Analytics ids are not a way to pick a person to write to.
- **One note, shown once in total across all the accounts it targets.** The
  first time the card is shown on any of them, the note is used up (the claim
  is atomic in `note_claim_targeted()`). Reply, "Not now", × or ignoring it all
  end it. The same person on two accounts is asked once, not twice.
- **No offer, discount or upgrade wording.** One question about what the
  player did. A note that sells breaks the trust the apology is meant to keep.
- **Targeted and generic notes are separate** (Pierre, 9 Nov 2026, reversing
  the first draft's "a targeted account never gets the generic note"). The
  targeted note is about one event (an apology, one question); the generic
  one asks an engaged player why they learn. Blocking the generic note forever
  would lose that answer from exactly the players Pierre already talks to.
  Only one card per check and per page load, so they never stack.
- **Creating a note is one SQL call** (`create_targeted_note`, emails or ids),
  so a new targeted note needs no code change or deploy.
- **No admin UI.** Pierre adds notes with SQL; the tables are server-only.
- Copy is plain text. The client never renders it as HTML.

### A new account on a used browser starts fresh (8 Nov 2026, brief 34)

A player used all 10 runs on account A, then logged in with a second Google
account (B) in the same browser. B's new profile took A's name, and B was at
10/10 at once: the browser kept the name and both daily counts with no account
id, and a refresh with no server row kept A's number. The server data was
correct for both (`docs/reports/account-switch-case-2026-11-08.md`).

Decided (Pierre):

- **Everything the game saves in the browser is per account; only the mic
  calibration stays per device.** One mechanism (`src/lib/accountStorage.ts`,
  keys `<key>@<userId>`) for name, daily counts, stats cache, every setting,
  TONEder swipes and the rest. A new account starts with fresh runs and its
  own new name; A → B → A shows A's values again, and switching never resets
  a count. The first version of this brief kept device settings per device
  and tagged each account value with an owner; Pierre overturned that the
  same day ("anything per account, otherwise it's too complicated"). The
  calibration stays with the browser because it measures the mic and room,
  and recalibrating per account would be annoying. The rejected alternative,
  one daily counter per device, was a rule left over from guests.
- **Guest code in `/app` is removed.** No anonymous in-place upgrade, no
  guest-progress adoption, no "create an account first" detours or pending
  intents: `/app` has had no guests since brief 24. The `guest` tier stays
  for site pages and the guest clip ticket.
- **The run cap stays soft.** `api/run.ts` counts and never refuses; the
  client decides. A player who clears storage or opens a private window gets
  the server count back on the next refresh. A hard server cap was considered
  and left out.

### Two tier gates, two meanings — and every word is free (15 Sep 2026)

`docs/SPECS/flappytone-SPEC-clip-catalog-r2.md` had the clip pipeline mark the
first `TIER_LIMITS.free.wordsPerTone` words of each tone `min_tier='free'` and
the remaining 25 `'pro'`, reusing one number for two different jobs. The clips
Worker enforces `min_tier` at `/clip/:id` with a 403, but `Game.tsx` built the
run from the UNFILTERED inventory — so a guest or free player flew words whose
clips were refused and heard the synthetic sweep for roughly 83% of cues. It
also contradicted a rule CLAUDE.md already stated: `pickWord`, feeding a scored
run, must never be limited by a tier's word count, because a guest's count is
zero.

Resolved by splitting the two gates rather than deleting either:

- **`min_tier` = game access.** "May this tier's run fly this word." It is what
  the Worker enforces at the edge, and now also what the run's word pool is
  filtered by — the two cannot disagree. Marking a future word `'pro'` gates it
  in both places at once, with no code change. That lever is the reason the
  per-tier architecture was kept.
- **`TIER_LIMITS[tier].wordsPerTone` = practice depth.** A COUNT, applied only
  to the visualiser's per-tone practice list (guest 0, free 5, pro all). It
  never reaches the game's pool.

**Every one of the 120 words is `min_tier='free'` today** (a data update, not a
migration), and `seed-words.ts` now defaults new words open. So observable
behaviour is identical to production: all 120 words for every tier, guests
included, and no cue that was recorded becomes synthetic.

**The run's pool reads the tier synchronously, from `tier.ts`'s store, not from
`useTier()`.** `tier` could not simply join the run-owning effect's dependency
array — a late answer would tear down and rebuild a live `Run` mid-flight,
which is exactly why the prefetch already lives in its own effect. `getTier()`
answers immediately and, after the first resolution in a session, correctly.
The one stale case is the very first run after a cold load, where the store
still holds its `"guest"` default; a small effect keyed on `tier` repairs it in
place through `run.setWords()` — the same seam a late inventory fetch uses,
which leaves already-spawned gates alone and tears nothing down. Since the
store's default is the narrowest tier, resolution only ever widens the pool.


**v1's "no accounts / no gameplay backend / no persistence" was a shipping boundary, and it is now deliberately lifted (5 Sep 2026).** It was the right call for v1 — staying client-only let the game ship and validate fast, and kept the privacy story simple (no server ever sees a voice). It was never a permanent architectural law. Real traction changed the calculus: a leaderboard is inherently shared state that cannot live in one browser, cross-device progress is the honest payoff behind "sign up to save," and the EarlyBird monetisation needs a notion of a paying account. So accounts + a backend are now the decided direction, not a non-goal.

**Chosen stack: Supabase (auth + Postgres) + Cloudflare R2 for object storage.** The deciding factor was auth — Cloudflare has no managed consumer-auth product, so an all-Cloudflare path meant hand-rolling auth on D1; Supabase Auth (incl. anonymous sign-in) covers it first-party, and Postgres fits the tone-analytics roadmap better than D1's SQLite. R2 wins object storage on zero egress and is already the repo's clip-storage plan. Full rationale + the schema/security/scaling design live in `docs/flappytone-ARCH-supabase.md`; the scoped first build in `docs/flappytone-SPEC-supabase-phase1.md`.

**How it's introduced, so it doesn't become slop:** identity via Supabase anonymous sign-in (an anonymous user upgrades in place to a permanent account on email signup — no guest-row migration); personal gameplay stats stay **local-first** and sync up only on signup; the only server write for anonymous users is the leaderboard score, through a server-authoritative Vercel function holding the service-role key (clients never write it). RLS on every table, written performance-correct from line one. Every schema change is a numbered migration. Region Tokyo (permanent). **Not yet shipped — the code is still client-only until each piece lands.** When a piece lands, update CLAUDE.md and PRD.md to match what is actually in the code, not what is planned.

### Tier enforcement, server run counting, and payments ship (8 Sep 2026)

Phases 3–4 of `docs/flappytone-SPEC-monetization-launch.md`: `TIER_LIMITS`
went from defined-but-unconsumed to the thing that actually gates a run, a
word list, and a leaderboard row, and `api/webhook-ls.ts` became the first
real money in the codebase. Several of these closed gaps that only showed up
once the wiring existed to expose them:

**The run cap's day boundary is the client's local date, server-bounded, not
UTC.** `api/run.ts` takes `day` from the client (`YYYY-MM-DD`, its own local
date) rather than computing it server-side, because the cap should reset on
the player's day, not UTC's — storing UTC would reset a Taiwan player's runs
at 8am local. A client-supplied date is also a client-supplied lie, so the
server bounds it to within `DAY_MS` of its own UTC clock: a device clock can
shift the boundary by the timezone difference, but it cannot claim a day a
week away to reset the counter early. This is the opposite tradeoff from
`api/score.ts`'s `week_id`, which is computed server-side only — a leaderboard
week is shared, contestable state where every player must agree on the
boundary; a personal daily cap is not.

**Guests are counted locally; accounts are counted server-side — not because
one is more trusted, but because only one has a durable identity.**
`daily_runs` (migration `0010`, tightened by `0011` to permanent accounts
only) exists specifically so a free/Pro account's cap can't be reset by
clearing `localStorage`. A guest's identity *is* whatever's in localStorage —
clearing it mints a new anonymous user, so a server-side guest row would cap
nothing a player couldn't already evade for free. `dailyLimit.ts` keeps
guests local-only rather than pretending a server count means something for
a tier that has no durable identity to hang it on.

**`api/score.ts` was writable by anonymous sessions until this pass.** It
verified the JWT but never checked `is_anonymous`, so anyone could open
devtools, mint an anonymous Supabase session, and POST a real row onto the
public leaderboard — `GameOver.tsx`'s `canJoin` gate was the only thing
standing between a guest and a write, and a client-side gate is not
enforcement. Closed with a `403` when `user.is_anonymous` (see
`f42c0d1`). Recorded as an incident, not a tidy-up: the leaderboard was
spoofable by anyone who opened devtools for the several days between Phase 1
shipping and this fix.

**`hasJoined()` tested for the existence of a `profiles` row, and that
stopped being a fair proxy the moment something other than `joinBoard()`
started creating one.** It was correct while `joinBoard()` was the only
writer. Once account signup started creating a `profiles` row too (the stats
sync, and the marketing-consent write), a brand-new account read as
"already joined" and its first scored run posted to the public board with no
opt-in — caught in play, by a real signup taking exactly this path. Fixed by
checking `leaderboard_scores` instead (`1b2339a`): no client can write that
table, so a row there is proof of an actual join, not an inference from a
side effect.

**Anonymous sign-in is now unreachable from any live path.** `joinBoard()`
was the only caller of `signInAnonymously()`, and joining the board no longer
signs a guest in anonymously first — a guest sees the board and their
would-be rank without an identity at all, and only an email account can post
a score (see `api/score.ts`'s `is_anonymous` check above). Existing anonymous
rows from before this change were deliberately left alone: a legacy anonymous
player who joined the board keeps their row and their scores, but a fresh
run under that identity no longer submits, since posting requires a
non-anonymous session now.

### A refunded player keeps their chosen name (8 Sep 2026)

Renaming is Pro, enforced by a `BEFORE UPDATE` trigger on `profiles` that
refuses a `display_name` change without an `entitlements` row. The trigger
gates the *change*, not the stored value, so a player who buys Pro, renames,
and then refunds keeps the name they chose. Their `has_access` goes back to
false and they cannot rename again.

Found while testing the first real Lemon Squeezy purchase end to end: the
board row still read "Pitiao" after the refund had revoked access.

Left as it is. Reverting a name on revoke means either storing the generated
one to restore or minting a new one, and then taking something visible away
from someone who paid, over a single $19 refund. This is a one-time purchase,
not a subscription with routine churn, so the case is rare and the graceful
failure is the right one. Documented rather than fixed, because the trigger
reads like it enforces "only Pro has a custom name" and it does not — it
enforces "only Pro can *set* one".

### Tiers and payment: accounts stop being the Pro tier (8 Sep 2026)

**Accounts stopped being the Pro tier.** `docs/flappytone-SPEC-monetization-launch.md`
Phase 2 splits identity from payment: a free email account is now the
guest→free gate (persistence, a real leaderboard row, ~10 runs/day, per-tone
visualiser practice), and Pro is a second, separate gate on top — depth,
content and customization (every word, full history, customization), not run
quantity. This resolves in the opposite direction from "Phase 2: accounts as
the Pro tier, built ahead of the product" below (6 Sep 2026) — that entry is
left as the historical record of what was decided then; this entry is what
changed two days later and why. The earlier framing made sense when accounts
were dev-gated with nothing downstream to protect; once a real signup funnel
and a run-cap were both on the table, gating persistence itself behind a $19
purchase was the wrong shape — a free account is what makes "sign up to save"
honest, and Pro needs to be about depth or it has nothing to sell once saving
your progress is free.

**Email confirmation is off, deliberately.** Every confirm-on-signup is an
inbox round-trip — leaving the game for the mail app and finding the way back
— which is exactly where phone signup funnels lose people, and it breaks
outright in a webview (same class of failure as the LINE mic bug). Cost
accepted: an unverified address can be squatted by someone else; recovery
rests on password reset, which does reach the real owner regardless. Custom
SMTP remains a launch gate either way, since reset mail still needs to
deliver.

**The rename gate is a trigger, not a policy.** `prof_update` has to stay open
to free accounts — the stats sync writes `best_score`/`total_runs`/`streak_*`
through that same policy — so gating renames on Pro can't be "no policy for
free accounts" the way `leaderboard_scores` gates writes entirely. RLS is
per-row, not per-column: a policy cannot say "these columns but not that
one," and `WITH CHECK` only sees the new row, so it can't even tell whether
`display_name` changed. A `BEFORE UPDATE` trigger sees both rows, so
`enforce_rename_entitlement()` (migration `0007`) lives there instead,
raising only when `display_name` changes without an `entitlements` row with
`has_access`. Verified against the live DB: rename blocked without Pro,
allowed with it, non-name updates unaffected.

**Two migrations were needed to take the trigger function off the API**
(`0008` then `0009`). `0007`'s function must be `SECURITY DEFINER` — it reads
`entitlements`, and the player it runs for can't see anyone's row but their
own — which means it's also exposed as a PostgREST RPC, since every function
in `public` is. `0008` revoked EXECUTE from `anon`/`authenticated` and the
advisor still flagged it: Postgres grants EXECUTE on a new function to PUBLIC
by default, and those two roles were reaching it through that grant, not one
of their own, so revoking from the named roles removed nothing (`proacl`
still read `=X/postgres`). `0009` revoked from PUBLIC, which is the grant
that actually mattered. Worth recording so `0009` doesn't look like a
redundant no-op migration later.

### Phase 1 shipped, and where it departs from its own spec (5 Sep 2026)

Ring 1 landed: `profiles` + `leaderboard_scores`, `api/score.ts`, anonymous
auth, a dev-only magic-link login. Four decisions overruled
`flappytone-SPEC-supabase-phase1.md` while building it, each for a reason worth
keeping:

- **Anonymous sign-in is lazy, not at app load.** The spec called for
  `signInAnonymously()` on boot. But nothing in Phase 1 needs an identity until
  a player joins the board, and signing in at load mints an `auth.users` row for
  every drive-by visitor — most of whom, at a ~6% return rate, never play twice.
  Sign-in now happens inside `joinBoard()`. Concurrent callers share one
  in-flight promise, or two components mounting at once would race and create
  two users.
- **The board is open to everyone, not a free/Pro split.** The spec gave free
  players the top 3 and locked the top 50 behind Pro. A board nobody can see
  cannot make anyone competitive, and this is the first week it has any data at
  all. Gating can come back once there is something worth gating.
- **Display names are generated, never typed.** The spec captured a name in the
  join modal. Choosing a name is now a Pro feature, so the modal shows a
  generated `BraveSparrow42` read-only. This also preserved an existing
  guarantee for free: `src/analytics/session.ts` promises it never sends
  anything the player typed, and there is now still no text input in the game.
- **`runHistory.ts` was left alone.** The spec asked to rename its per-tone
  fields to match the DB columns now, so the Phase 2 sync becomes a plain copy.
  The local shape is `{gates, accSum, unheard}` and the DB's is
  `{attempts, hits, sum_accuracy, best_accuracy}` — not a rename but a real
  mapping, since `hits` and `best_accuracy` aren't tracked locally at all.
  Renaming the persisted shape means bumping `toneflap.history.v1`, which wipes
  every existing player's history and best score to save writing a small
  function in Phase 2. Not worth it.

Three things the build discovered rather than decided, all now folded into
`0001` rather than left as a trail of corrections:

- **A raw-SQL migration must `GRANT` explicitly.** The dashboard's table editor
  does it invisibly; a migration does not. RLS policies narrow access, they do
  not grant it, so correct-looking policies still yield "permission denied for
  table" without the grants.
- **`leaderboard_scores.user_id` points at `profiles`, not `auth.users`.** With
  both tables referencing only `auth.users`, PostgREST saw no relationship
  between them and could not resolve "top scores with each player's name" in
  one query. The constraint also states the invariant the product relies on:
  joining the board is what creates the profile, so a score without one is a
  bug, and now fails in the database rather than rendering as a nameless row.
- **There is no `prof_update` policy.** One was written, and the security
  advisor immediately flagged it for letting an anonymous user edit their
  profile. It wasn't exploitable — it checked `auth.uid() = id` — but it was
  unused, since names can't be edited in Phase 1, and an unused write path is
  only surface. Phase 2 adds it back for permanent accounts, gated on
  `is_anonymous`.

**On squashing:** the three fixes above first landed as migrations 0002 and
0003, then were squashed back into a single `0001` and the remote schema
rebuilt from it. That is only defensible because nothing had shipped, no other
environment had the schema, and both tables held zero rows. Once this is
deployed the ledger is append-only: you fix a migration with another migration,
because someone else's database has already run the old one.

### Phase 2: accounts as the Pro tier, built ahead of the product (6 Sep 2026)

Accounts are **not a free-tier feature**. Signing up is what Pro *is*, so the
plumbing landed first and the features it unlocks come with the paid tier. All
of it — `tone_stats`, the profile aggregates, the sync, the account card — is
dev-gated and unreachable by a player.

That framing resolved a contradiction that had been sitting in the plan:
renaming was marked Pro while accounts were going to be free, which would have
shipped an account that could not do the one thing an account is for. With
accounts *being* Pro, `prof_update` returns, gated on the `is_anonymous` claim
— set by Supabase Auth, unwritable by a client, so it is safe to authorise on.

**Lifetime per-tone stats did not exist, and the docs assumed they did.** The
sync plan said "upload the player's per-tone aggregates at signup", but
`runHistory.ts` only ever kept per-tone data inside `lastRuns`, capped at five.
Uploading that would have made every new account's tone history five runs deep
forever. So `lifetimePerTone` now accumulates locally, added *additively* — the
`toneflap.history.v1` key is unchanged, a store saved before the field seeds it
from `lastRuns`, and nobody's `bestScore` is wiped to gain a field that can be
approximated. `scoring.ts` gained a per-tone `best` alongside it, following the
same unheard-exclusion rule `accSum` already used.

**`tone_stats` has no `hits` column**, though ARCH sketched one. Nothing in the
scoring code defines what a "hit" is, and inventing a metric to fill a column
is how a number nobody trusts gets onto a chart. It stores `unheard` instead —
a real measurement, and a meaningful one given the rule that an unclear signal
is never scored as wrong.

**Sync is merge-by-max, in both directions, and it is the same operation on
signup as on a second device.** These aggregates are monotonic records of
things the player did — a count of runs, a best score, a longest streak — so
taking the larger of each cannot lose an achievement, needs no clocks to agree
and needs no conflict UI. It over-counts only if one run is recorded on both
sides, which is far cheaper than deleting a week of practice. Because signup
and second-device sign-in are the same merge, there is no separate "claim your
guest data" path to get wrong. The server is written first and local updated
only on success, so a half-done sync leaves the device still holding
everything. `lastRuns` and `lastPlayedDate` stay local: one is a display cache
of *this* device, the other decides whether today continues the streak, and
neither has an honest cross-device answer.

### The server owns account stats; max-merge removed (brief 05, 14 Oct 2026)

Brief 04's audit showed max-merge losing real practice: device A 10 runs +
device B 4 new runs synced to 10 on both, and `accSum`/`attempts` maxed
independently could pair numbers from different devices. Additive counters
cannot be max-merged. So an account's runs are now ADDED on the server, one
POST per run (`api/runlog.ts` → `record_run()`, migration 0030), idempotent
by a client `runId` so the outbox can retry freely. The device keeps a cache.

- **Free runs are now stored server-side** (they were not under spec C):
  only the runs that count, and only the latest 5 (trimmed on write), which
  is exactly what the free Progress screen shows. Pro keeps every row, so the
  per-day trend keeps reading `run_log` and no `daily_stats` table was
  needed (brief 04's draft dropped). If a Pro account ever holds tens of
  thousands of rows, a server-side rollup is the next step.
- **Two flags, not one `p_counts`**, because the local semantics differ: a
  quit counts for counters and accuracy (`onRunQuit` → `recordRun`) but not
  for the streak; a restart counts for nothing; tutorial/learn/single count
  for nothing. The API derives both from mode + outcome.
- **Guest adoption is a snapshot, not a merge.** Totals are frozen at the
  moment of sign-up/sign-in, while the session is still the guest's, and
  added once (`adoptions` table). Only an unowned store is ever snapshot: a
  store that is an account's cache carries `owner`, and sign-out clears it,
  so no number can be added twice. Pre-brief-05 devices that were already
  signed in are not adopted (their totals were already max-merged up); they
  just become a cache.
- **`day` may be up to 7 days old** (was ±24h) so an offline run still lands.
  The streak only ever moves forward from the server's last day, so an old
  day cannot extend it. Not a security boundary (the run itself is
  client-reported).
- Free is always last 5 with an empty state; no lifetime fallback (Pierre),
  replacing brief 04's interim `accuracySource`.

### Player tone shapes: daily sums, an SQL add, and one table per job (28 Sep 2026)

Spec B (`docs/SPECS/flappytone-SPEC-player-tone-average.md`) stores a Pro
player's own average tone shape. Decisions made building it:

- **Sums per day, not one row per attempt, and not merge-by-max.** A sum
  plus a count answers "average up to D" and "average in a period" with one
  row per key per day played. Merge-by-max — the account sync's rule —
  cannot combine sums, so this is a separate write lane, not an extension of
  `tone_accuracy_stats`.
- **The add is an SQL function (`add_tone_shapes`), because PostgREST's
  upsert can only replace a column.** Read-modify-write from `api/shapes.ts`
  would race two tabs posting at once. The function is `security invoker`
  (the service role already bypasses RLS, so definer rights would add
  nothing) with execute revoked from PUBLIC (0009's lesson). Checked live:
  two posts to one row summed element-wise, in order, count added.
- **Keys match `tone_accuracy_stats` (`"2"`, `"3-2"`), not the spec's
  `'t1'`/`'3+2'`,** so the two tables join on `key = target`.
- **Capture is asked per gate (`captureShapes: () => getTier() === "pro"`),
  not once at Run construction** — the same late-tier reason the run pool
  reads the synchronous store. Posted once from `Game.tsx`'s run-effect
  cleanup, which every end path (game over, quit, restart, leaving) goes
  through; `keepalive` so it survives a navigation.
- **Drawn in raw chao, not height-aligned.** The player's line is in their
  calibrated chao space and Jane's in hers; spec A found a board that reads a
  player low makes the T2/T3 cue lean T3. Only Jane's captures are in the
  repo, so the mismatch could not be measured before shipping. Raw first;
  whether to add a "shape only" (mean-height-aligned) view is decided after
  real Pro runs exist to look at.

### Pro run log: one row per run, a fifth sole writer (29 Sep 2026)

Spec C (`docs/SPECS/flappytone-SPEC-pro-run-history.md`) stores a Pro
player's all-time run history and feeds the per-day accuracy trend. Where it
departs from the spec, and why:

- **Keys are `"1".."4"` / `"3-2"`, not the spec's `"t1"` / `"3+2"`,** so
  `run_log.per_key` joins `tone_accuracy_stats` and `player_tone_shapes` on
  the same key. Same call spec B made.
- **`restart` is a fourth outcome, stored as itself.** The game already
  reports it (`RunEndReason`), and folding it into `quit` would lose the
  difference between leaving and starting over. `RunOutcome` in
  `runHistory.ts` gained it, so the local list labels it "restarted".
- **A new `api/runlog.ts`, not an extension of `api/run.ts`.** `api/run.ts`
  counts a run for every account and answers with a cap; this logs a full row
  for Pro only and can fail without affecting the cap. Two jobs, two writers.
  It is fired from `Game.tsx`'s `reportRunEnd`, not the effect cleanup that
  posts shapes: the cleanup does not know how the run ended, `reportRunEnd`
  does and every end path goes through it. Runs with no scored gate are
  still logged (`tone_acc` null, empty `per_key`), since the run happened.
- **The trend is read client-side** from each row's `per_key` (`day` +
  `per_key` for every row) and aggregated in `dailyTrend`. Fine until a
  player has thousands of runs; an RPC or view is the next step if it gets
  slow, and needs no second table.
- **No backfill, free runs never stored** (Pierre, as the spec says). A
  player's first Pro session shows the local last 5 and a note until the
  server has rows.

## Tone pairs

### Neutral tone gets a sentinel, not a new concept; pairs cap at exactly two syllables (19 Sep 2026)

Importing HSK/TOCFL word lists surfaced two gaps `tonepairs-v1`'s four
hand-picked words never hit: fully neutral-tone single syllables (的, 了,
...) and real two-syllable words where one syllable is neutral (a
grammatical particle following a toned one). Both needed a decision.

**A neutral single syllable is stored as `tone: 0`, not a new sentinel.**
`tones[]` already used `0` for a neutral syllable inside a multi-syllable
word (see `wordsFromCatalog`'s comment in `words.ts`, predating this
change). Reusing that value for the singular `tone` field instead of
inventing e.g. `5` means no second neutral-tone concept for this file or
CLAUDE.md to explain. `import-words.ts` now accepts a single all-neutral
syllable (previously refused outright) and writes `tone: 0`;
`words_tone_check` was widened from `1-4` to `0-4` to allow it
(`supabase/migrations/0017_neutral_tone.sql`). A *multi*-syllable word with
no toned syllable at all is still refused — there would be no tone for a
label or a corridor lookup to key off, single or multi.

**This costs nothing downstream, because `wordsFromCatalog` already
excluded `tone: 0` from the live inventory before this change** — its
validation only ever accepted `tone ∈ {1,2,3,4}` for the singular field.
Pierre's decision was "don't show single neutral-tone syllables in the
game" and that was already true, for a completely unrelated reason (the
validation predates this task). No code changed to achieve it.

**`isMulti()` moved from "any `syllables > 1`, no neutral anywhere" to
"exactly `syllables === 2`", full stop.** Two changes bundled into one
function:
- The neutral exclusion is gone. A real two-syllable word's natural
  neutral syllable (its corridor measured from the speaker's own
  recording, never a tone-keyed lookup — the same "shape-agnostic corridor"
  argument as the "Shape-agnostic corridor for multi-syllable words"
  entry above) has no reason to be excluded from the live pairs pool. The
  one guard that looked necessary — a word where *every* syllable is
  neutral — turned out to be unreachable: `wordsFromCatalog` guarantees
  `tone` is a real 1-4 value, and that value always comes from one of
  `tones`' own entries, so a `Word` with no real tone anywhere cannot exist
  in practice. The guard was written, then deleted once a test fixture for
  it turned out impossible to construct.
- The upper bound changed from "any count > 1" to "exactly 2". The word
  lists this task imported include 3+-syllable words that should land in
  the catalog (recordable later) without silently reaching the live
  "pairs" mode the moment they're published — `isMulti`'s old unbounded
  upper limit would have let that happen with zero code change, which is
  exactly the kind of silent scope creep CLAUDE.md's tier-gate incidents
  warn about.

Two tone-keyed lookups needed a `0` entry to survive a neutral syllable
reaching them: `TOLERANCE_FACTOR` in `gates.ts` (`toleranceChao`'s
`Math.max(...tones.map(t => TOLERANCE_FACTOR[t]))` would otherwise hit
`undefined` → `NaN` the moment a pair's `tones` held a `0`) and
`TONE_LINE_COLOR` in `toneColors.ts` (the HUD's per-syllable tone colour).
Both got `0: 1` / a neutral grey respectively, rather than special-casing
the caller. `DEFAULT_POLYLINES`/`shapeForTone`/`GATE_DURATION_S` — the
other tone-keyed lookups in `gates.ts` — are never reached by a pairs gate
at all (`makeGate` builds a word's corridor from `shapeForWord`, which
reads the word's own measured `polyline`/`durationS` directly), so they
needed no change.

### The booth silently killed the mic on a fresh `npm run dev`, only surfaced by recording pairs (19 Sep 2026)

Recording the `tonepairs-v1` batch was the first time this session's local
booth flow had actually been exercised end to end against `npm run dev` —
Jane's original 120 words were recorded some other way. It exposed a real,
unrelated bug that had nothing to do with multi-syllable words themselves:
`Recorder.tsx` tied `stopMic()` to a bare `useEffect(() => () => stopMic(),
[])`. React StrictMode (dev only) mounts every component, fires its effects'
cleanup once as a diagnostic, then mounts again — an effect that connects is
expected to reconnect on that second setup; this one only ever disconnected,
since the actual `ensureMic()` happens earlier, in `Overview.tsx`'s click
handler, before `Recorder` ever mounts. So every entry into the booth in dev
killed an already-live mic session moments after arming: Chrome's tab
indicator flashed on then off, macOS's own input indicator never got the
chance to settle, the level meter never moved, and nothing re-acquired the
stream because nothing was watching for that *kind* of loss — it's a clean
`stopMic()`, not a track `ended`/`mute` event, so `onMicLost`'s recovery path
(below) never even fired; mic status went straight to `"idle"`.

Fixed by tying `stopMic()` to the actual "leave the booth" click (every path
back to the list already funnelled through one place) instead of the mount
lifecycle. Production never double-invokes effects, so this was invisible
there the whole time — only local dev testing, which is what actually
changed in this session, not the branch's own code.

Separately, and worth keeping even though it wasn't the root cause here: the
booth never surfaced `subscribeMicStatus()` (`src/audio/session.ts`) at all,
unlike the game's `MicStatusBanner`. A genuine OS-level track loss
(`ended`/`mute` — a Bluetooth mic switching profile is the common real-world
trigger) left Jane with no signal and no way to recover, since the booth's
Pause/Resume button only toggles the take detector, never the real
`MediaStream` (deliberately, so pausing doesn't drop the pre-roll buffer).
`Recorder.tsx` now shows a banner while mic status isn't `"live"`/`"idle"`,
plus a manual "Reconnect mic" button for when `recoverMic()`'s own retry has
already given up.

### Shape-agnostic corridor for multi-syllable words, because sandhi (18–19 Sep 2026)

A pair's corridor is measured from that recording's own contour
(`src/dev/clipCutMulti.ts`), not built from the single-syllable per-tone node
templates `templateContour` uses. Sandhi is why: a tone's realised shape
depends on what follows it — a 3+2 first syllable never reaches chao 5, a 3+3
first syllable rises like a Tone 2 — so a corridor built from citation
templates would teach a shape the speaker did not produce, which is the one
thing the call-and-response contract (demo, then fly what you just heard)
cannot survive. This mirrors `AVERAGED_TONE_SHAPE`/`toneClassifier.ts`
staying voice-independent for a parallel reason (see "A speaker, not a voice
enum" below): both are cases where genericizing would teach the wrong thing
to every player, not just save a line of code.

Confirmed by rendering real tone-pair recordings through the production
renderer (`shapeForWord`, `corridorChaoAt`, `corridorToleranceAt`,
`drawVisualiser`) unchanged — the implementation review's finding that gate
geometry needs no multi-syllable-specific code held all the way to shipping.
The one geometry change was `corridorToleranceAt`'s width factor: a pair
takes `max(TOLERANCE_FACTOR[t] for t in tones)` across every syllable's tone,
not just the first, so a pair with one Tone 3 syllable gets Tone 3's wider
tolerance even if the other syllable is a Tone 1.

### Classic pool is single-syllable by construction (18–19 Sep 2026)

`min_tier` (game access) and syllable count are different gates, same as
`min_tier` and `TIER_LIMITS.wordsPerTone` are different gates (see "Two tier
gates, two meanings" below) — conflating either pair was already a documented
incident once, so this one was built as an explicit filter from day one
rather than left to fall out of whatever `pickWord` happened to touch.
`isSingle(w)`/`wordsOfTone` restrict the classic run's own pool to
`syllables === 1`; the multi pool (`multiWords`/`pickMultiWord`) is a
parallel, separate draw, not a superset filtered at score time. Three
downstream places that would otherwise have silently assumed one tone per
gate instead say so explicitly:

- The tone-mismatch classifier (`isDrasticToneMismatch`) and its accuracy
  boost (`applyClassifierBoost`) are both off for `syllables > 1` gates
  (`src/game/run.ts`) — the classifier is trained and tuned on
  single-syllable shapes only, and running it against a two-syllable contour
  would misread every gate, not just decline to help.
- Lifetime per-tone stats (`RunStats.perTone`, `applyGate` in
  `src/game/scoring.ts`) skip multi-syllable gates entirely rather than
  crediting them to the first tone — a pair's outcome is real, but it isn't
  a fact about that one tone.
- `wordsFromCatalog`/`wordsForTier` (`src/game/words.ts`) don't filter by
  syllable count at all — the catalog test asserting "120 published words"
  had to grow to 124 once the pair batch published, precisely because that
  test exercises the raw catalog, not `Game.tsx`'s own separate syllable
  filter. The two must not be conflated when reading test counts either.

## Written tones follow TOCFL, speech follows the recording (12 Oct 2026)

Brief 01 put `words.pinyin`/`tones` on TOCFL's MOE base tones (一 = yī,
不 = bù, Jane's full-tone re-records; migration 0028). That exposed a mixup:
the pair averages and every combo stat were keyed on WRITTEN tones, so the
"1-4" average already held the spoken yí of 一定/一樣, and the fix would have
pushed 一下/一共 (said yí) into it too. Pierre's rule: **anything written
follows TOCFL; anything about speech follows what was spoken.**

- `spokenTones()` (`src/game/sandhi.ts`) is the one source: the existing
  Taiwan sandhi rules (一/不 by the next syllable, 3+3 → 2+3, half-third
  folded to 3), unless the recording carries its own override. Every gate
  carries `spokenTones`; tone accuracy, the classifier, per-tone/per-combo
  stats, Pro tone shapes, the run log and `make-tone-averages` read it.
  Labels, pools, the combo pickers and corridor width keep the written tones.
- **The override is a recording attribute** (`word_clips.spoken_tones`,
  migration 0029), for the same reason style is: 和 is hé in Jane's textbook
  take and hàn (Taiwan reading) in her natural one. Rules cannot derive that.
  Its pinyin label is `hé/hàn` so a natural-run player is not surprised; the
  written tone stays 2. v2's "one clean wall hit on 和" was this mislabel,
  not a misread.
- **The picker stays written** (learners look words up that way), so drilling
  "3+3" files results under "2+3", and 一下 drilled under "1+4" lands under
  "2+4". Accepted.
- **Old stats are not migrated.** Rows stored before this keep their written
  keys; "3-3" is never spoken, so `isSpokenKey` hides it from every display
  (data kept). Old 一/不 attempts stay mixed into "1-4"/"4-1"/"4-4" — few,
  and indistinguishable from real ones.
- The 一 rule ignores ordinal/standalone 一 (第一) and 看一看; none are in the
  pairs catalog today.

## Speech style: natural becomes playable (7 Oct 2026)

Spec: `docs/SPECS/flappytone-SPEC-speech-style.md`. The setting picks which of
a word's two recordings plays; nothing else forks (same words, tiers, board,
stats). Decisions worth keeping:

- **A word with no natural take drops out of a natural run; it does not fall
  back to its textbook take.** Twelve words have no natural recording. A
  fallback would put a slow textbook corridor inside a run the player chose
  for everyday speed, with no sign of why. Dropping is honest and
  self-healing: the word returns the moment it is recorded and published. It
  is a third filter after `min_tier` and tier/level (`resolvedPool`), not a
  change to either gate. The visualiser's rail drops the same words.
- **Calibration and the guided tutorial are always textbook.** The board is
  anchored on the player's own Tone 1 and Tone 3 from slow, clear gates
  (PRD §5.4); natural-speed gates would anchor it on shallower shapes (the
  natural T3 dip is the reason the classifier below fails). `Run` forces
  textbook for `mode === "tutorial"`, so no caller can pass the wrong style.
- **Guest is textbook by tier, not by overwriting the setting.**
  `effectiveSpeechStyle(tier)` is read at the use site; the stored value is
  never touched, so a free/Pro player who signs out and back in keeps their
  choice. UX gating only — a guest ticket can fetch a natural clip, and that
  is not a boundary worth defending.
- **The classifier is off for natural gates (floor rule).** On 185 scorable
  single-syllable clips per style, textbook anchors gave natural speech 163
  right and 3 clean wall hits (textbook: 174 and 0); natural T3 fell from
  100% to 76%, because natural T3s dip less and the T2/T3 cue leans on the
  dip. Style-aware anchors recovered T3 (37→46) but lost T2 (33→25), left
  3 clean wall hits and raised hits under trouble (38→57). Neither bar
  (0 clean wall hits, T3 near textbook) was met, so Pierre kept the floor:
  `isDrasticToneMismatch` and `applyClassifierBoost` do not run on natural
  gates (hard rule 8: unclear signal is never scored wrong). Tone accuracy is
  separate and does follow the style, T2/T3 cue included — it never costs a
  heart and scores a right natural T3 0.85 (0.77 textbook-anchored). Revisit
  only with a new `classifier-check` run showing 0 clean wall hits.
- **Classifier v2 gets the boost on natural gates, never the collision
  (10 Oct 2026).** v2 (`toneClassifierV2.ts`) still has one clean wall hit
  on Jane's natural clips — 和 hé, which she says as a pure fall and v2
  reads as a decisive T4 — so the floor rule's bar (0 clean wall hits) is
  not met for the collision. The boost only ever raises a score, so with
  `toneClassifierV2` on, a natural single-syllable gate runs the classifier
  for the boost alone (`run.ts`: `classifierApplies` vs `mismatchApplies`).
  With v1 nothing changed: natural gates still skip the classifier.
- **One pool for everything recorded about the player** — stats,
  `player_tone_shapes`, `run_log`, board, run cap. No style column
  server-side. The Pro tone-evolution chart draws Jane's average for the
  player's *current* effective style; a player who mixes styles sees their own
  line (all history) against one style's reference.
- **Natural is placed on the board with TEXTBOOK's chao map (8 Oct 2026).**
  Natural first shipped with the placement step skipped, on the idea that its
  heights were "in the session's own chao space". They were not: they were in
  the cutter's ±15-semitone measure space. Natural T1 sat at chao 3.3
  (textbook 4.6) and T2/T3/T4 moved 1.1/0.9/1.5 chao (textbook 2.8/3.2/3.0):
  flat, mid-board corridors that no calibrated player's voice matches.
  Pierre's bar is a "true" corridor: real shape, real timing, real size
  relative to textbook. A stretch of natural onto the citation span would
  inflate every natural shape to textbook size and hide the difference
  (T3 ×3.4). So `process-clips --style natural` cuts the speaker's textbook
  takes too and applies textbook's per-cohort map to the natural cohort of
  the same key (`cohortPlacements`); a key with no textbook cohort is left
  unplaced with a loud warning. After: T1 4.57, moves T2 2.5 / T3 2.2 /
  T4 2.4 — on the board, still flatter than textbook, as she spoke it (raw,
  before any map, natural ranges are 57–85% of textbook's). Each style is
  measured against its own session's f0Center (textbook 199 Hz, natural
  181 Hz); on T1 the paired-word offset is +0.12 chao, immaterial. Re-done
  as a rows-only re-publish (`--no-upload`). Effect on the classifier with
  textbook anchors: natural T3 96% (76% before), but natural T2 51% — the
  floor rule stays. Two candidate T2/T3 votes (low-point time; time in the
  bottom third of the contour's own range) with natural anchors reach T2
  44/47, T3 49/52, 1 clean wall hit (`he2`, read as a fall) and 15 under the
  stress variants (textbook 1); they are tuning flags, off, measured with
  `classifier-check --votes lowTime,dwell --loo`.
- **Fallback bundle stays textbook-only**, for the reason the bundle is
  default-speaker-only already: a dead network means no clip audio, so only
  corridors are left, and shipping both styles would weigh on the landing
  page for nothing.
- **Deploy order:** the clips Worker before any client that sends `?style=`.
  An old Worker ignores the param and would serve textbook audio under a
  natural corridor.
- **Analytics:** `run_end.speechStyle` is the run's own style (`Run.speechStyle`,
  so a tutorial or a guest reads textbook), `visualiser_session.speechStyle`
  the effective style, `setting_changed` key `speech_style`. Closed
  two-value union; nothing typed.
- **The dev `?style=` override was removed** once the setting replaced it —
  it would have let a guest or the tutorial fly natural in dev, which the
  production rules above forbid.

## Clip pipeline

### Style is a recording attribute, not a speaker row or a words column (27 Sep 2026)

Natural-speech pronunciation is coming: alongside today's slow, exaggerated
"textbook" citation-form takes, speakers will record a second, faster,
more natural style. Where that property belongs was the actual decision —
the mechanics (a check-constrained column, a wider PK) followed once the
placement was settled.

**Not a `speakers` row.** A voice and a pronunciation style are independent
axes — Jane can record both styles, and a future second speaker will too — so
folding style into the speaker roster would either force one speaker per
style (duplicating `f0_seed`, `gender`, `accent` for no reason) or grow
`speakers` a `style` column that describes zero of its own attributes and all
of one relationship. This is the same shape argument "A speaker, not a voice
enum" (below) makes about `word_clips` vs. a `voice` enum on `words`: whichever
table gets an attribute that isn't true of every row of that table is the
wrong table.

**Not a `words` column either.** A word's hanzi, pinyin and tone don't change
between styles — only how it's said does, and "how it's said" is exactly what
`word_clips` already exists to hold (polyline, duration, onset — all
per-recording, never per-word). Style joins that list. The alternative —
`words.style` — would need a word to exist twice, once per style, which
breaks every `word_id` foreign key and the `min_tier` game-access gate that's
supposed to be identical for every voice AND every style of one word.

**So: `word_clips.style`, a `check (style in ('textbook','natural'))` column,
default `'textbook'` so every existing row backfills for free. The primary
key widens to `(word_id, speaker_id, style)`** — migration `0024`. This is
the same move `0015` made for speaker (widening `word_clips`'s key rather than
inventing a side table), for the same reason: a recording is uniquely
identified by word × speaker × style, and the PK should say that outright
rather than leaving two rows silently colliding on `(word_id, speaker_id)`
the moment a natural take is uploaded for a word that already has a textbook
one.

**The game did not read `natural` at this migration, on purpose (it does since the Speech style entry above) — this migration shipped
infrastructure and the booth, not a game feature.** `src/data/words.ts`'s
live catalog query and the Worker's `GET /clip/:speaker/:id` both gained an
explicit `.eq(...,"style","textbook")`/`.eq("style","textbook")` filter,
rather than relying on "no natural rows exist yet" to keep them out — the
moment a natural clip is published, an unfiltered `word_clips!inner` embed
would arrive with two rows per word and the "exactly one clip" guard in
`flattenCatalogRows` would silently drop that word from the run, which is a
worse failure than being explicit costs nothing to avoid. `export-fallback`
bundles textbook only for the same reason the bundle is speaker-scoped to the
default voice only (see "A speaker, not a voice enum" below): the fallback is
the dead-network path, and nothing on that path should teach a corridor shape
the shipped game doesn't score yet.

**The booth is the one place `natural` is live today.** `/booth/words`'
pending/recorded split is now (list × style) — the list picker's pills pair a
list with a style, e.g. "TOCFL1 textbook" / "TOCFL1 natural", each with its
own count and its own "Start recording" pass, because a list can be finished
in one style and still have work in the other. `process-clips`, `verify-clips`
and `/raw`'s upsert conflict target all take `--style`/`?style=`, required and
validated exactly the way `--speaker` already was — for the same reason: the
pitch-search seed, cohort duration medians and review thresholds are already
one-voice properties, and now they're one-voice-one-style properties, so a
forgotten flag would normalise a natural cohort against a textbook map (or
the reverse) and write the result over the other style's rows. The one
exception is the pitch-search *seed* itself — `speakers.f0_seed` describes the
speaker's voice, not the recording style, so a textbook run may still borrow a
reference measurement from a natural published word and vice versa.

### A speaker, not a voice enum (16 Sep 2026)

The game needed a second recorded voice, and the cheap version of that is a
`voice` column on the clip: `'female' | 'male'`. It was rejected before it was
written, because one column would have carried three unrelated facts — who
recorded the take, what range it reads as to a player, and what accent they
speak. The moment a Beijing recording exists, a `voice` enum either grows a
second dimension or starts lying.

So a voice is a **row** (`speakers`) with attributes — `gender`, `accent`,
`is_default`, `active` — and a recording is a row in `word_clips`, keyed
`(word_id, speaker_id)`. A third speaker is an `INSERT`, not a migration. If
adding a voice ever needs a schema change, the shape is wrong.

**The player's setting stores an axis, never a speaker id.**
`CalibrationSettings.voice` is `{ gender }` and nothing else. A stored id
breaks the day the roster holds two male Taiwanese speakers — which one did
they mean? — and it breaks worse when that speaker goes inactive, since a
preference then names a voice that cannot be played. `resolveSpeaker` answers
the id fresh each session from whatever is active, and deliberately falls back
to the default when the axis matches more than one active speaker: picking
arbitrarily would make the voice a player hears depend on row order.

**Each voice flies its own measurements.** `word_clips` holds `polyline`,
`onset_s`, `clip_s` and `duration_s` per recording, not per word. That is not
thoroughness, it is the call-and-response contract: the corridor has to be
measured from the clip the player just heard, or the demo teaches one timing
and the gate scores another — the exact invariant PRD §6 exists to hold ("demo
length == gate length == polyline timeline"), which one shared polyline across
two voices would break for whichever voice did not record it. It is also
cheap, because polylines are in Chao space, normalised per speaker: the two
voices' contours are already directly comparable, so nothing downstream has to
learn about speakers to read them.

**`AVERAGED_TONE_SHAPE` and `toneClassifier.ts` stay voice-independent, on
purpose.** This will look like an oversight to whoever reads the roster work
next, and it is not. The averaged shape is a tone *shape* reference in Chao
space, which is already normalised per speaker — a man's Tone 2 and a woman's
Tone 2 are the same curve there, in different Hz. Turning it into a
per-speaker table would change the classifier's reading, and therefore
scoring, for every player who has ever played, to gain nothing a second voice
actually needs. The generator (`src/dev/make-tone-averages.ts`) says so in the
header it emits, so a regeneration cannot quietly drop the warning.

**The back-compat `/clip/:id` route was removed early**, rather than carried to
a later contract step as the plan had it. Back-compat exists for users running
the old thing; nobody is — live flappytone.com still serves the pre-migration
Blob build, so the single-segment route had no caller anywhere in the world.
Keeping it would have meant a route that guesses a speaker, which is precisely
the failure mode the speaker-scoped cache key exists to prevent.

**The pitch-search seed became a roster column, which is the one thing the
earlier entry below says not to do — and it is not the same move.** "Clip
catalog: DB + R2 migration" pinned `SEED_F0_CENTER = 168` precisely because
*deriving* it, from the last published word's own measured reference, moved 90
of the 120 shipped polylines in their third decimal: silent, and not
re-derivable afterwards without knowing the exact prior seed. That hazard is
recomputation, not per-speaker-ness. `speakers.f0_seed` is a stored, reviewed
number that changes only when someone edits a row, and Jane's holds exactly
`168`, so her corridors resolve to the same value by a different route —
verified byte-for-byte: `--speaker jane --all --dry-run` produced output
identical to the pre-change run, and all 120 `wordsFallback.json` rows were
unchanged.

What forced it is that 168 is not a neutral default for anyone but her. It is
roughly a female Taiwanese speaker's conversational centre; against a ~110Hz
male voice it centres the search band nearly an octave high, which is exactly
the condition octave correction exists to survive and sometimes does not. The
failure is not loud — the cutter does not refuse, it returns a plausible
polyline measured off the wrong harmonic, and the corridor ships. So the seed
had to be a property of the speaker, and `process-clips` had to stop accepting
a run with no speaker named: `--speaker` is required, validated against the
roster, and an unknown id exits non-zero rather than falling back to the
default and writing over her rows.

`clipPipeline.test.ts` now pins the resolution as well as the number, and adds
the test the golden was missing: it re-cuts all four anchors at a male seed and
asserts the measurement *moves*. A golden that cannot be broken by the input it
guards is decoration.

**The review's medians had to follow for the same reason, and this one was
observed rather than reasoned about.** A male take was flagged "276ms against a
tone-2 median of 1050ms" and, separately, "f0Center is probably wrong for this
speaker". Both statements were true. Both were artefacts of comparing him to
Jane — the duration median was her cohort's, and the pinning was the wrong seed
squashing his contour against a rail. Two correct-sounding flags, one cause,
and neither pointing at it. `clipReview` still only flags and never blocks, but
`cohortMedianMs` is now contractually this speaker's own (computed from their
published `word_clips` rows, falling back to the run's own cuts for a first
session), and the messages name the voice so a misattributed median is visible
in the report instead of being inferred from it.

**`export-fallback` bundles the default speaker only**, and stopped writing
`exportedAt`. The first is not a shortcut to revisit: the bundle is the
dead-network path, and a dead network means the clips Worker is unreachable
too, so no clip audio plays whichever voice the player picked — a second
voice's rows would be weight on the landing page's critical path describing
geometry nobody can hear. The second is smaller and worth recording anyway,
because the timestamp looked like provenance and functioned as noise: this
file's job is to be diffable, an empty `git diff` after a re-export is the
proof that a pipeline change moved no measurement, and a line that changes
every run trains you to read past exactly that signal. Nothing ever read the
value.


### The booth arms the mic on purpose now, not by arriving (16 Sep 2026)

The recording booth used to go passcode → "Tap to start" → a live
microphone. The screen that told Jane to get ready *was* the screen that was
already recording, and there was no state in between where she could see what
was left, what was done, or decide to do nothing.

That cost real audio. The all-done screen's "Redo a word" button read
`goTo(recorded[0].id)` — no picker, just a jump to whatever sat first in the
recorded list, microphone live. During the live pipeline test Pierre tapped
it expecting a list, landed on `ma1b` (媽) without realising the booth was
listening, spoke, and replaced Jane's published take with his own voice. The
row flipped to `recorded`, which removed 媽 from the published catalog, from
the Worker's word map and from the calibration flight; running
`process-clips` would have shipped the wrong voice. Repaired by hand with an
`update words` and an R2 delete.

The fix is not a picker — a picker alone would have made that tap land on the
right word with the microphone just as live. Three rules, in
`src/record/boothArming.ts` so they are testable and cannot drift back into
render code:

- **Only the bulk pass arms itself.** Working down the pending list is the
  booth's whole reason to exist and must still cost zero taps, so "Start
  recording" arms immediately. Every other way of reaching a word — "Record
  this one" from the overview, a chip on the recording screen — lands
  **paused**. Re-recording is now two deliberate taps rather than none.
- **A `published` word asks first.** `published` means the clip is live in the
  game; `recorded` means uploaded but not yet through `process-clips`, so
  nothing downstream has consumed it and replacing it costs nothing. Only the
  destructive case gets a confirm.
- **A take that replaced a published clip stops the run.** Without this, a redo
  advances straight into the next word with the microphone still live — the
  same accident wearing a different hat.

Two structural consequences. `Overview.tsx` now owns the word fetch, the
session id and the `Uploader`, because "Back to list" must not rebuild the
upload queue and drop a take still in flight; `Recorder.tsx` is handed all of
it as props. And **pause does not tear down the frame sink** — it returns
early inside it and disarms the detector, because rebuilding the sink would
drop the pre-roll buffer and clip the first syllable after Resume. The sink's
install-once discipline predates this and is load-bearing for a different
reason (see its own comment); pause had to fit around it, not through it.

**Multi-voice is deliberately not built here.** The same 120 words need a male
recording, but `words.status` is one row per word and a second voice makes
that a one-to-many — a schema question with knock-ons into R2 key layout and
`process-clips`, not a UI one. All the booth carries today is
`BOOTH_VOICE` (one constant, rendered in the overview header) and a refusal to
cache the pending/recorded split locally, so a reshaped `GET /booth/words`
needs no reconciliation when that lands.


### Clip catalog: DB + R2 migration overrides the plan (Sep 2026)

`docs/SPECS/flappytone-SPEC-clip-catalog-r2.md` moved the word catalog from
three flat files (`wordlist.ts`, `glossary.ts`, `public/ref/manifest.json`)
to a Supabase `words` table, and clip audio from git-tracked
`public/ref/*.wav` to two private Cloudflare R2 buckets behind a Worker
(`workers/clips/`, `clips.flappytone.com`). Several of the spec's own
decisions were overridden while building it — recorded here because the spec
text itself still says the earlier thing:

**ES256, not HS256, for the Supabase session JWT.** Supabase signs with an
asymmetric P-256 key, not a shared HMAC secret — the project has no
`SUPABASE_JWT_SECRET` to give the Worker. `workers/clips/src/supabaseJwt.ts`
verifies against the project's own JWKS (`createRemoteJWKSet`, cached per
isolate) and pins `algorithms: ["ES256"]` explicitly, so a future weaker key
type can't silently widen what's accepted. This is a different trust model
than `api/score.ts`'s, which never needed to name an algorithm because it was
never written against a plan that assumed HS256.

**Guests get clips; the spec's "no JWT ⇒ no clips" was dropped.**
`POST /token` never hard-fails — a missing, malformed, expired, or anonymous
Supabase session all mint a `guest`-tier ticket rather than a 401, because a
guest playing with real reference audio is the product; only
`min_tier='pro'` words are actually gated at `GET /clip/:id`. Since nothing
gates the *common* case any more, bulk download is now stopped by
defence-in-depth rather than a single wall: both R2 buckets are private (no
`r2.dev` URL, no public/custom domain, no CORS policy — the Worker is the
only reader), there is no listing endpoint, `/clip/:id` serves one clip per
request, and tickets are short-lived (30 min) and IP-bound
(`verifyTicket` rejects a ticket replayed from a different IP outright, not
just "less trusted"). The last layer — a Cloudflare WAF rate-limit rule on
`/clip/*` and `/token` — is specified in `docs/SPECS/R2_SETUP.md` but **not
yet configured**; a live probe of 20 rapid `POST /token` from one IP returned
20×200, no 429. Until that rule exists the defence-in-depth list is one
layer short of what this section describes.

**`min_tier` gates game access; `TIER_LIMITS.wordsPerTone` gates visualiser
practice depth — conflating them was a real incident, not a design choice.**
The spec's per-tier word split (a fixed number of words per tone free, the
rest `min_tier='pro'`) was implemented exactly as written, by every agent
that touched it, and still broke the game: `CLAUDE.md` already stated "a
guest's zero-word visualiser cap must never starve their actual game," and
the spec's split put ~83% of the run's own word pool behind `pro` for every
non-Pro player, so the scored game played a synthetic sweep for most cues.
The bug was invisible to a task-vs-task or task-vs-plan pre-flight scan
because both sides were internally consistent with the spec — it was the
spec that contradicted an existing invariant, and nothing was checking specs
against `CLAUDE.md`. Fixed by splitting the two gates for good: every word's
`min_tier` is `'free'` today (the game's run pool and `/clip`'s gate both
read it, and stay in agreement by construction, not by convention);
`TIER_LIMITS[tier].wordsPerTone` still controls how many words per tone the
*visualiser* lets a tier practise, independent of `min_tier`. Re-tiering the
game later is a data-only `UPDATE`, not a rule change.

**The shared edge cache stores `public`; the browser is handed `private`.**
`GET /clip/:id`'s cache key carries only `id` and the catalog's own
`updated_at` (as `?v=`) — nothing about the caller — so the object behind it
is safe to share across every requester once the pro gate has already run.
Cloudflare's Cache API refuses to store a response marked `private`, so the
cached copy is written `public, max-age=604800, immutable` and rewritten to
`private` only on the way out to the browser, so no intermediary between the
edge and the player holds a per-player response.

**`contour` is excluded from `wordsFallback.json`**, along with `raw_key` and
`recorded_session` — overriding the original plan's Decision 7, which
assumed the landing tone charts read a fallback row's `contour`. They don't:
`ToneAverageCard`/`ContourSpark` read `polyline` via `toneAverages.ts`, and
nothing in `src/` reads `contour` off a fallback row at all. Shipping it
anyway was ~23kB gzip of dead weight on the landing page's critical path,
against the migration's own de-bloat goal. The DB column is untouched —
`process-clips` still writes real `contour` data to every row — this only
narrows what gets bundled into the client.

**`SEED_F0_CENTER = 168` is a pinned constant, not derived from the
catalog.** The pipeline's pitch-search reference used to be read off the
last published word's own measured `f0Center`; seeding from that (201.4Hz on
one run) instead of `make-clips`'s original literal 168 moved 90 of the 120
shipped polylines in their 3rd decimal place — small, but silent, and not
re-derivable after the fact without the exact prior seed. Now a named
constant in the side-effect-free `src/dev/clipPipeline.ts`, guarded by a
golden `cutClip` test over all four anchor takes (verified non-vacuous: the
201.4 seed fails all four).

**`manifest.test.ts`'s job moved to `src/data/catalogSeam.test.ts`, the
invariant did not.** `CLAUDE.md`'s pipeline rule #5 said the manifest test
is the seam between the cutter and the game — a renamed field there
degrades silently to an empty inventory, which looks exactly like the game
working. The manifest itself is on its way out (Task 13, not yet done — see
CLAUDE.md's "clip catalog" section), so the seam moved to the catalog row
shape: `catalogSeam.test.ts` pins `CATALOG_SELECT`/`wordsFromCatalog`/
`FALLBACK_COLUMNS` together and lives in `src/data/`, outside everything
Task 13 deletes, so the guard survives that task rather than needing to be
rewritten by it.

**Task 13 landed (Sep 2026).** `public/ref/*.wav` is untracked (kept on disk
locally, not deleted), `public/ref/manifest.json` is deleted, and so are
`api/upload.ts`, `api/auth.ts`, `api/_passcode.ts` + its test,
`src/dev/pull-recordings.ts`, `src/dev/make-clips.ts`, and
`src/dev/manifest.test.ts`. `@vercel/blob` is out of `package.json`.
`wordlist.ts`'s `WORDS` array and `words.ts`'s `loadWords`/`manifestToRows`
adapter are gone; `wordlist.test.ts` and `simplified.test.ts` were
retargeted at `wordsFallback.json` rows, and `run.test.ts`/`words.test.ts`
at `wordsFromCatalog` directly. `_passcode.ts`'s `json` helper — the one
piece of it the four surviving functions still needed — moved to
`api/_json.ts` rather than being deleted with the passcode gate itself.
`seed-words.ts`, `upload-clips.ts` and `migrate-raw.ts` are kept as frozen,
already-run historical scripts (their own headers say so now);
`seed-words.ts` no longer compiles (both its inputs are gone) and was
dropped from `tsconfig.node.json`'s `include`. CLAUDE.md, PRD.md and this
file were updated to match; TESTING.md needed no changes (its one
`public/ref/` reference is to files that are still present on disk, just
untracked).

**Clips are the whole take, not the voiced window (9 Aug 2026).** Cutting on
voicing dropped a median of 360ms of audible material, worst on Tone 3 where
creak reads as unvoiced — `yuan3` shipped as 453ms of a 1495ms recording.
`make-clips` now copies the recording verbatim (15ms fade at each end only).
The corridor is still measured over the voiced window alone — only the
*audio* moved, not the shape. See `src/dev/clipCut.ts`.

**Three clocks on one cue, and they must not be folded together:**

| manifest field | `run.ts` field | what it is |
|---|---|---|
| `clipS` | `durationMs` | the whole file — how long the world freezes and the mic stays shut |
| `onsetS` | `sweepDelayMs` | file start → tone start; the dot holds through it |
| `durationS` | `sweepMs` | the tone window; the gate and the corridor |

`clipS` is not `onsetS + durationS` — there's 106–832ms of audio after the
tone window ends. Reading the cue's length off the tone window let a cue play
into a live mic; `onsetS` is bounded by `clipS`, never by `durationS`, since
seven words have more lead-in than tone.

**Tone 3 corridors are measured, not synthetic (16 Aug 2026).** 22 of 30 raw
T3 takes used to measure as a falling third that never rises — not because
her speech lacked the rise, but because `clipCut.ts`'s voicing rescue and
run-merge gap were both too narrow for T3's creaky trough, discarding the
rise before it was ever measured. Fixing that let all 30 T3 words measure a
real dip-and-rise; `shapeForWord` no longer special-cases tone 3.

**Word ids are a registry, not a recomputation.** `src/record/wordlist.ts` is
merged into by the importer — an id, once minted, never moves, even if the
word is dropped from the list. With 是/事/市 all `shì`, recomputing ids from
list order turned `shi4b` from 事 into 试 the moment a word was inserted.
`id` is the blob key, the clip filename, and the manifest key — moving it
relabels audio that's already recorded.

## Gate duration vs. clip length — known, unresolved

`GATE_DURATION_S`/`tuning().gateDurationS` started as each clip's own length
(`durationS` from the manifest), so demo, corridor, and scorer ran on one
clock. **T1 and T3 no longer match their clips** — T1 is tuned to 0.55s
against an 880ms `ma1.wav`; T3 to 1.25s against a 1.33s clip. This was a
deliberate tuning move (T1 was the worst-scoring tone in play, because it
asked for a note longer than the flat part of one) but it breaks the
"demo length == gate length" invariant the clip pipeline was built to hold:
the demo now visibly holds longer than the gate scores, for those two tones.
Not fixed — see `tuning.ts`'s `gateDurationS` doc comment. Retune from the
Lab if this gets revisited; don't just restore the clip length without
re-checking T1's scores.

## Score and tone accuracy are separate numbers (28 Sep 2026)

One number used to do two jobs. A gate's "accuracy" was the corridor error on
the gate's own clock (`scoreGate`) — right for a **game score**, where early,
late or a wall hit should cost points, and wrong for **learning**: a correct
tone said 150ms early scored low, and a wall hit scored 0 even when the shape
was right. Pierre's product direction: the product teaches tones, the game is
a wrapper. So every gate now gets two numbers (spec A,
`docs/SPECS/flappytone-SPEC-tone-accuracy.md`), and they must not be merged
back into one:

- **Score** is unchanged: `scoreGate`, the boost, the mismatch collision,
  Perfect/Good/OK, points, hearts, the leaderboard.
- **Tone accuracy** (`src/game/toneAccuracy.ts`) is measured on the player's
  own utterance, time-normalised, against the speaker's per-tone or
  per-combo average, and feeds every stat a player learns from: per-tone and
  per-combo stats, the pause/game-over/progress breakdowns, the visualiser.
  It is measured in every mode and on a wall hit; only an unheard gate has
  none.

Decisions made while building it, each for a measured reason:

- **T2 and T3 targets use the classifier's T2/T3 cue** (Pierre). The T2 and
  T3 averages correlate 0.73, so on shape alone a T2 said for a T3 kept most
  of its accuracy. With the cue (weight 0.8, a starting value from Jane's
  clips): T2-for-T3 0.55, T3-for-T2 0.40, against 0.87/0.94 for the right
  tone.
- **Movement size and the cue are scaled by the shape match.** Without it a
  T4 fall scored 0.56 as a T3 — the right *amount* of movement and a big
  drop, in the wrong shape. With it, a tone from another family scores ~0.
- **Pairs are judged against the exact combo's average**
  (`AVERAGED_PAIR_SHAPE`, 5–20 clips per combo), simple even stretch, no
  per-syllable cue. Combos with a neutral syllable return null and are never
  stored.
- **Measured on the utterance, not the gate.** `longestUtterance` uses the
  same merge rule as `heardUtterance`, so a cough before the tone is its own
  run and does not stretch the alignment. The gate still cuts the voice off
  at its edges, so in the game an early or late flight is not bit-identical
  — `run.test.ts` pins that it moves tone accuracy less than the score.

**Old per-tone numbers were reset, not migrated** (Pierre): they meant
corridor accuracy. Locally a `statsVersion` field (2) zeroes every per-tone
number once and keeps runs, best score, gates, words and the streak. On the
server a **new table** (`tone_accuracy_stats`, migration 0025, one row per
target: `"2"` or `"3-2"`) replaces `tone_stats` rather than clearing it:
sync is merge-by-max in both directions, so a cleared `tone_stats` would have
been refilled by the first device (or old open tab) still holding an old
lifetime total. A separate table makes that impossible by construction;
`tone_stats` is marked deprecated and can be dropped once no old client
writes it.

**Open:** the fallback corridors (tutorial, wordless gates) are measured from
Jane's citation `ma` takes and differ from her word averages — flown
perfectly they score ~0.72–0.77. The reference choice for those gates is
Pierre's to make; nothing switches it silently.

## Classifier v2: measured cues, no averages (10 Oct 2026)

v1 compared a shape with Jane's averaged T2 and T3, which correlate 0.73 —
so "which average is it like" was weakest exactly where it mattered, and a
learner's early, fast T2 rise looked like her T3. v2 (`toneClassifierV2.ts`)
measures the shape on real time against fixed thresholds instead. Decisions,
each from a measured case:

- **T2 vs T3 by phonetic cues** (turn-point timing and the fall before it —
  Shen & Lin 1991, Moore & Jongman 1997 — plus rise share, rise speed, drop
  share, low point). Jane's T2 turns early and rises slowly over ~56% of the
  syllable; her T3 turns late and rises fast over ~41%. The turn is the
  middle of the low stretch, not its first frame (a T3 that falls fast, holds
  and rises late).
- **Placement was checked, and is not the cause** (`exp/tone-placement`,
  dry runs only): Jane's raw T2 really dips (2.6 st vs T3's 5.9); per-tone
  placement adds ~0.1 chao. A shallower T2 target only scored better by
  moving her clips and the threshold together.
- **Rules from single failures, each kept non-decisive where it guesses:**
  T1 needs a high tail (≤ chao 3 is never T1) and ≥ 350ms (a 233ms flat
  fragment read "T1 100%"; falls may be quick — Jane's natural 是 is 255ms);
  a fall from mid board is a falling-only T3, never decisive; a shallow,
  mid-turning dip with no T3-sized drop is judged on depth alone (Pierre's
  T2 and Jane's own 回 read T3); a deep floor start drops the two drop votes,
  never decisive (it cost a T2 a heart on a low-reading board); the low-point
  search skips the first 12% (a two-frame onset glitch stole a T3's dip); a
  zigzag (movement > 8× range) is "none".
- **Confidence from summed evidence, not the mean.** A vote near 0 is no
  evidence; averaging it in made a clear T2 read 53%. The read is unchanged
  (sum and mean share a sign); only the percentage moved. The boost
  threshold stayed 0.9 — v2 boosts as often as v1 (Jane 52 vs 49, Pierre
  42 vs 44).
- **Heart bar 0.6, not v1's 0.5**: the shape midway between Jane's T2 and T3
  averages votes -0.52 under v2.
- **Tried and dropped:** weighting depth above timing, and merging the two
  rise votes — each lost Jane's shallow natural T3s (很, 女). Rise share is
  Jane's best cue (96%) and Pierre's worst (59–69%); depth is the reverse.
  No weighting won on both, so the six votes stay equal.

Result: Jane's clips all read right in both styles; stress textbook 419
right / 0 wall hits (v1 409/0), natural 342/8 (v1 330/14); on Pierre's 126
visualiser attempts ~87% match the aimed tone, and hearts taken on his
textbook attempts go 2 → 0. v1 stays as `classifyToneV1` behind
`toneClassifierV2` until v2 has been played for a while.

## T2 vs T3 is decided by the dip, not by correlation (28 Sep 2026)

Regenerating `toneAverages.ts` from 120 words to 211 clips (the
`make-tone-averages` fix) broke two classifier tests, and checking why against
Jane's real measured contours (`word_clips.contour`, 211 single-syllable
textbook clips, `npm run classifier-check`) showed the classifier itself was
the weak part, not the new averages. It told T2 from T3 by correlating the
whole shape with each tone's average plus hand-tuned dip/plateau bonuses and a
0.12 winner-over-runner-up margin. With more clips the T2 and T3 averages
correlate 0.73 with each other (was 0.66), so real T2s sat inside the margin
and read "none": 29 of 47 named correctly, down from 34. No retune could fix
it — right and wrong reads overlapped in margin (能 read as a wrong T3 by
0.125 while 16 correct T2s won by less), so every setting traded wall hits on
correct speakers against correct reads, and the dip/plateau bonuses made no
difference at all.

**The replacement measures what phonetics says separates the two tones.**
Correlation still picks the family — level (T1), dip-then-rise (T2/T3), fall
(T4) — where it works well. Inside the dip-rise family, four votes, each placed
on the line from the T2 average (-1) to the T3 average (+1): the drop before
the low point (alone 96% on Jane's T2/T3 clips), the low point's height, the
drop's share of the whole movement (scale-free), and the old correlation
difference. The turning point's *timing*, the textbook cue, was measured and
left out: 83% alone, and it made every combination worse — Jane's turning
point moves more than her drop does. Every anchor is read off the averages,
so a regeneration moves them with no hand-set chao values.

Three details each came from a specific failure while building it:

- **The low-point vote exists because of the fallback T3 corridor.** It is
  measured from `jane_ma3` and is the textbook 214: it starts near chao 2 and
  drops only ~1, right on the drop cue's midpoint, and read as T2. How low the
  dip goes separates it, and that height is calibrated for this cue by
  construction — the board's lower half is anchored on the player's own Tone 3
  floor (PRD §5.4).
- **The drop is measured on the untrimmed contour**, from the highest point
  before the dip. The 25 Aug Lab case (a T3 that falls to the floor in its
  first tenth and holds) lost its whole fall to the 5% onset trim. The onset is
  protected instead by skipping a leading rise of more than 0.5 chao — neither
  35 nor 214 begins by climbing, so that is a scoop or a tracker transient.
- **Naming a tone and taking a heart are separate bars.** A T2/T3 read names
  the tone outside a ±0.1 dead zone, but only costs a heart
  (`ToneClassification.decisive`) at ±0.5, when no single cue votes for the
  other tone by 1 or more, and when the dip has no voicing gap of 100ms+
  (creak — rule 8). The dissent rule closed the documented "T3 80ms late
  collides" gap in `run.test.ts`.

Result on the 211 clips: 200 named correctly (was 185), T2 43/47 (was 34),
T3 52/52 (was 46), boosts 184 (was 171), no wall hits on correct speech
either way. Across eight simulated-trouble variants (miscalibrated range,
shifted board, jitter + dropouts, creak gap, onset scoop): 1579 right with 2
wall hits, against 1459 with 6. Known weak spot: a board that reads the player
low (range ×1.3, shift −0.6) names only ~25 of 47 T2s — mostly as a
non-decisive T3, so the boost is lost but no heart is. Test re-baselines, each
with its reason in the test: the "hold-then-rise 0.4/0.5 must stay T2" cases
(a 2-chao fall to chao 1 is a T3 by every measure on Jane's clips — none of her
T2s dips below ~1.8), a shallow-T3 case that is now allowed to read T3
non-decisively, and the bonus-mechanics tests, which tested code that is gone.
**This changes live scoring** (the boost and the mismatch collision both read
the classifier), so it needs flying in the Lab before it ships.

## Tone-mismatch collision / classifier boost (25–29 Aug 2026)

`src/game/toneClassifier.ts` is a standalone correlation-based tone
recognizer, originally built for the Visualiser tab. It's now also wired
into scoring two ways (`src/game/scoring.ts`):

- **`isDrasticToneMismatch`** — a confident classifier read of a drastically
  wrong tone (T1/T4 confused with anything, or a confident T2↔T3 mixup)
  forces a wall-style collision. Enabled off a played-back Lab session where
  it reliably caught correct-shape T2/T3 attempts flying into the wrong
  gate. Known, accepted gaps: a shape with correct timing shifted ~80ms late
  can still read as a confident wrong tone; a brief off-corridor wobble too
  short to be a real wall hit can read as a confident mismatch on its own.
  A softer sibling that *capped* (rather than collided) any mismatch existed
  earlier and was removed (26 Aug 2026) — it fired on far more borderline
  cases and was never separately validated in play.
- **`applyClassifierBoost`** — the mirror case: a confident (≥0.9) read of
  the *correct* tone can raise a gate's accuracy, since corridor tracking
  punishes timing/precision the classifier doesn't care about. Ships on by
  default — a false positive here only over-rewards, it doesn't cost a
  heart, unlike the mismatch-collision side.

## Calibration flow rewrites

Calibration has been redesigned twice; both changes are recorded in
`src/pitch/calibration.ts`'s own doc comments (`REACH_TO_TONE_SPACE_UP`/
`_DOWN`, `RANGE_UP_SEMITONES_MIN`) rather than here, because the code *is*
the current spec and a second prose copy would drift from it. Summary: the
original three-`mā` and later quiet/talk/high/low-sweep flows are both gone.
Since 29 Aug 2026, the board's upward half is anchored off an actual Tone 1
the player flies in the calibration tutorial, and the downward half off an
actual Tone 3 floor — not off a deliberate reach — so `reachToToneSpaceUp/Down`
are both 1 (no claw-back). Read `calibration.ts` directly before touching any
of this; the file explains its own history better than a summary would.

## Analytics: Blob → PostHog (Aug 2026)

Gameplay and traffic analytics used to flow through a Vercel Blob-backed
pipeline: one JSON file per session, pulled with `pull-analytics` and
summarized with `report-runs`. That hit Blob's Hobby-plan "advanced
operations" cap as player volume grew, because every flush was a `put()`.
Both scripts are gone; read funnel/per-tone/quit-histogram numbers as live
PostHog Insights instead.

**Accepted reliability gap:** PostHog's JS SDK doesn't persist a queue across
a tab close, force-quit, or offline period, unlike the old Blob pipeline's
localStorage-backed retry-on-load. Mitigated with a short batch window
(`request_queue_config.flush_interval_ms`, 250ms) plus `send_instantly` on
`run_end`, which shrinks the loss window to "the last event or two before a
crash." This is a deliberate trade for not maintaining that machinery, not
an oversight — don't rebuild the old durability queue on top of PostHog.

**PostHog project is shared across several of Pierre's apps**, not
FlappyTone-specific (project id 426310, "Default project"). Its
`anonymize_ips` setting is left as the other apps had it, not changed for
FlappyTone specifically — check the current value with `project-get` before
assuming either way, and raise any change with Pierre first since it's
project-wide.

## Docs split: vision, hard rules, architecture (21 Oct 2026)

CLAUDE.md had grown to ~8,600 words and stated product scope as permanent law ("Out of scope", "Non-goals", "the product teaches tones by saying them"). On 20–21 Oct that made Claude argue against TONEder as an app tab, from the old "listening drills out of scope" line. Pierre's direction: FlappyTone makes tones less boring, abstract and hard through creative play; the flying game and TONEder are two expressions of it; learners now, teachers being explored; the product changes fast. So:

- CLAUDE.md is now short: the vision, how to read the rules, 15 hard engineering rules, game rules per game, commands, testing, working style, and a "not built yet" list that is explicitly not a limit. New creative ideas get one honest opinion, then help.
- The detail moved word for word to `docs/ARCHITECTURE.md` (stack, accounts and stats, clip pipeline, site pages, analytics, known limitations). Nothing was deleted.
- `docs/PRD.md` is now the flying game's spec only.
- The tone classifier's floor rule is a measured current setting, not a law; "never score unclear signal wrong" and "score vs tone accuracy" stay as rules.

Older entries keep their wording as history: where one says "out of scope" or "CLAUDE.md's X section", read "was not the focus then" and "ARCHITECTURE.md's X section".

## Tone listening test: one perception drill, public page only (20 Oct 2026)

Listening drills were out of scope: the product teaches tones by saying
them. Pierre lifted that for one public SEO tool, `/tools/tone-test`
("chinese tones test", "can't hear chinese tones"), because a no-mic quiz is
an easy first step and a shareable link. The game gets no listening mode.

- **Swipe, not buttons (Pierre).** A card with the hidden word, four tone
  corners placed like the marks (the two that end high on top). Release past
  30% of the way to a corner, or flick; a drag too straight up/down/sideways
  picks nothing. Taps on a corner and keys 1–4 also answer.
- **Next is a tap, never automatic.** Each card's clip then starts inside a
  tap, so iOS never blocks it; `wordAudio.ts` keeps one shared `<audio>`,
  unlocked by a silent play inside the Start tap, for the fetch gap.
- **Words are copied, not the catalog.** 40 single-syllable words, all
  guest-playable and recorded in both styles, so no DB or list change was
  needed. A clip that fails is replaced by a spare of the same tone.
- **Standard / Spoken** = textbook / natural recordings. Spoken is harder;
  the score is one number either way.

## Public tone visualizer: a separate page, reference shapes, a quick calibration (19 Oct 2026)

`/tools/tone-visualizer` (SEO S3) is the in-app visualiser's engine on a public,
no-signup page. Decisions (Pierre's, plus what the build forced):

- **Separate page, same engine, no fork.** Sending a search visitor into /app
  costs a navigation, a calibration funnel and a guest visualiser cap of 0
  words. Forking `Visualiser.tsx` would make two engines drift. The engine
  pieces were already standalone modules, so `src/site/checker/engine.ts`
  composes them; nothing was extracted and the Visualiser is unchanged.
- **Reference shapes, not words (Pierre).** A first version had 24 words
  with audio, more than a free account's visualiser gives (5 per tone), so
  signing up would have given less. Now the page practises tones against two
  lines the visitor picks: our speaker's natural-speed average, or the
  textbook Chao letters stretched to the same length. That shows the product's
  core idea (textbook vs real speech) and leaves words and audio to the app.
  Two sandhi pairs (3+3, 3+4) are teasers. `TIER_LIMITS` is untouched.
- **Scored against the line you pick.** Against the textbook line the T2/T3
  cue is off (`t23Cue = false`): it measures likeness to our speaker, and with
  it a perfect textbook 214 scored 0.84.
- **A ~10 s calibration (one mā, one mǎ), not the app's flow.** The board's
  halves come from the same anchors and function as the real calibration
  (`computeRangeHalvesFromExtremes`: T1 level up, T3 floor down); the centre,
  which the app measures from a talk step, is the geometric midpoint of the two
  medians. It is stored in its own key (`flappytone.quickcal.v1`) so a rough
  board never replaces a real one in /app. The game's calibration is used
  when the device has one.
- **The mic chunk is lazy, and the rule says so by name.** "Three entries"
  rule 1 allowed no `getUserMedia` in any site chunk. The checker needs it, so
  the exception is one module loaded by dynamic `import()`, and
  `vite.config.ts` gives the mic code a stable chunk (`mic-*.js`) so
  `npm run check:mic-chunks` can prove no page but /app and /record loads it up
  front. The import starts on pointerdown; if it is not ready by the click, the
  page asks for one more tap rather than opening the mic after an `await`
  (iOS loses the gesture).

## SEO pages: a route table, not one Vite entry per page (19 Oct 2026)

The SEO plan adds many indexable pages (a hub, tools, word pages, a
Traditional Chinese set under `/zh-tw/`). The existing pattern — one HTML file
+ one `rollupOptions.input` + one `vercel.json` rewrite + one
`PRERENDER_ENTRIES` row + a hand-edited sitemap per page — means five edits
per page and five places to drift (the sitemap and hreflang worst of all). So
every indexable page is one record in `src/site/routes.ts`, and prerender,
sitemap, llms.txt, head tags, dev URLs, page analytics and `?src=` all read it.
Content pages share one HTML shell and one client entry, copied to
`dist/<path>/index.html` per route; the folders need no Vercel rewrite. No
router or SSG dependency: the copy loop is ~30 lines in `prerender.ts`.

`/` and the legal pages stay on their own entries (`shell: "own"`): their
output was required to stay byte-identical, and moving them onto the shared
shell would change their head, chunking and URLs for no gain. Their head tags
are still hand-written in their HTML; `routes.test.ts` fails if they drift from
the table. The legal pages still have no PostHog (they had none before).
`?src=` is accepted only for a path in the table, so `first_seo_page` is a
closed set, never a raw URL.

## No home-bar padding on iOS (27 Aug 2026; broken by brief 54, restored Dec 2026)

**Rule:** on phones, the game's bottom nav and the focus screens (calibration,
live runs) get no `env(safe-area-inset-bottom)` padding on iOS
(`.app-game.is-ios` in App.css). Other platforms keep it (an edge-to-edge
Android install draws the gesture bar over the page).

**Why:** an installed iPhone app (home screen, black-translucent status bar,
iOS 26) does not get the whole screen. iOS lays the web view out the status
bar's height short of the bottom (797 of 844 px on a 390 × 844 iPhone) and
leaves a theme-colour strip under the page, where the home bar sits. Yet
`env(safe-area-inset-bottom)` still reports 34 px. Padding by it stacks on
that strip: an empty band under the nav labels (81 px of dead space in all),
and a run whose bottom is cut off.

**History:**
- 27 Aug (8cfb3af, "nav fixes"): the fixed nav with inset padding had the
  band; fixed by an in-flow nav with `padding-bottom: 0`. The reason was not
  written down.
- 24 Nov (3be4fcb, brief 54): `npm run shots` modelled the installed iPhone
  app as full-screen (844 px with the home bar inside the page), so its
  safe-area check said the nav labels were under the home bar. The padding
  was added back to pass it, and the band returned on real iPhones, plus the
  cut-off run (the canvas also counted that padding as room).
- Dec 2026: rule restored, iOS-only; `npm run shots` now lays the installed
  iPhone app out as iOS does (`src/dev/shots/shots.ts`); guarded by
  `src/app/iosSafeArea.test.ts`.

**Lesson:** emulated safe areas are a model, not the device. A change to the
phone shell's edges is checked on a real iPhone, installed from the branch's
preview URL. (The diagnostics panel used for this, commit 0cdcc0f, was
removed before merge; revert the revert to bring it back on a preview.)

## Top: clear the status-bar blur, 1.25× the inset (14 Dec 2026)

**Rule:** in the installed app, content starts at
`calc(env(safe-area-inset-top, 0px) * 1.25)` from the top: `.app` in App.css
(the game shell) and `.sky-nav-bar` in site.css (the landing's nav, which the
sign-up screen uses outside the shell). In a browser tab the inset is 0, so
nothing moves.

**Why:** iOS 26 blurs the status-bar strip in an installed web app, and the
blur reaches a few px past the 47 px safe area. With only the inset, the Play
home logo and bell and the sign-up nav sat half in the blur; the sign-up nav
had no inset at all and sat fully under it. Found by Pierre on an iPhone, 14
Dec. Guarded by `src/app/iosSafeArea.test.ts`.

## Landing/game split (Aug 2026)

The single-page app was split into three Vite entries (`/`, `/app`,
`/record`) so the marketing page stops shipping the game engine to visitors
who are just reading the pitch. `index.html` still carries a redirect for
home-screen installs saved before the split (`/` or `/?app=1`) — its own
comment says it's safe to delete once those installs have aged out; not yet.

## `?intent=visualiser` ignored first-time arrivals (fixed 2 Sep 2026)

A share link to the visualiser (`?intent=visualiser`, see CLAUDE.md's landing
split rule 2) silently dropped an uncalibrated visitor onto the Play home
screen instead: `GameApp.tsx`'s initial `screen` state only honoured the
intent when `settings` already existed (`initialIntent() === "visualiser" &&
settings`), reasoning that `<Visualiser>` can't render without a calibrated
grid. True, but the fix should have been "route to calibration first," not
"ignore the intent" — a share link's whole premise is a session that has
never opened the app before.

Compounding it: `pendingRef`, the ref meant to remember "go back to X once
calibration finishes," was write-only. `openVisualiser()` set it to
`"visualiser"` before sending an uncalibrated player into `calibrate`, but
nothing ever read it back — `onCalibrated` unconditionally routed into the
range-measuring tutorial flight, which unconditionally routed into the
guided teaching tutorial, which unconditionally landed on Play. So even the
*manual* path (tap Visualiser in the nav while uncalibrated → mic prompt →
calibrate → tutorial) never actually reached the Visualiser; the player had
to finish the whole onboarding funnel and tap Visualiser again themselves.

Fixed by: honouring the intent in `screen`'s initial state regardless of
`settings` (the tap-gate render branch already knew how to route an
uncalibrated arrival through `openVisualiser` → `calibrate`, it just never
got the chance); preserving `pendingRef` across `onCalibrated` specifically
for `"visualiser"` (every other intent still drops it, unchanged); and
reading it once the range-measuring flight ends (`onRunOver`'s calibratingRef
branch). `goHome()` now clears `pendingRef` on every path back to Play
(cancel, quit, mic error) so a stale `"visualiser"` can never leak into an
unrelated later onboarding and misroute it.

**Skips the guided teaching tutorial for this path (2 Sep 2026, same day,
follow-up).** The first fix above still routed a visualiser-bound player
through the full onboarding funnel — measuring flight *and* the guided
teaching tutorial ("fixed short sequence... text cue per gate", PRD §8) —
before landing them on the Visualiser, on the reasoning that "finish
calibration" meant finishing that whole funnel. It doesn't: the teaching
tutorial exists to teach the scored game, which a Visualiser-bound player
never asked for. `TutorialDone` gained a third variant,
`"calibrationVisualiser"` — same "Your grid is ready" moment as the ordinary
`"calibration"` variant, different body/button copy, and its `onDone`
(`finishCalibrationForVisualiser`) goes straight to `openVisualiser()`
instead of `startTutorialFromCalibration()`. `onRunOver` picks the variant by
checking `pendingRef.current === "visualiser"` right when the measuring
flight ends, before the guided tutorial would otherwise start. The
pre-calibration tap gate also grew a conditional line — "Before you can use
the visualiser, we need to personalize the grid to your voice." — shown only
when `!settings`, so a returning calibrated player still sees the plain "Tap
to start" and isn't told they need to do something they already did.

## Room noise is measured per session, not trusted from calibration (9 Oct 2026)

The voicing gate ignores sound below `noiseFloor × 3`. The floor used to be
measured once, in calibration's quiet step, and reused by every later session.
An installed iPhone PWA (its own localStorage, so its own calibration) had
saved 0.0044 — 7× Safari's 0.0006 on the same phone — which put the cutoff at
~0.013, right on top of phone-mic speech (0.008–0.015). Each word was heard as
it began and lost as it faded: "the bird reacts, then cuts off". Captured
on-device: the mic, the cue release/re-acquire and the AudioContext were all
healthy; replaying the capture through `PitchTracker`, 54 of ~200 speech
frames were voiced at the saved floor, 195 with the room measured fresh.

Now each game run and Visualiser visit measures the room itself
(`src/pitch/noiseMeter.ts`, wired via `src/game/sessionNoise.ts`): skip the
opening tap (`noiseSkipMs`), take the median over `noiseMeasureMs`, clamp to
[`noiseFloorMin`, `noiseFloorMax`]. In a run this lands inside the warm-up
hold (`warmupMinMs` raised 400 → 650 so it always fits); the saved value,
clamped, is used only until it lands. Measured once per session, not
continuously — runs are short, and a once-only window is simpler to reason
about. Accepted gap: a room that changes during a long Visualiser visit is
picked up on the next visit. The volume-warning screen could not host the
measurement: the mic deliberately isn't open yet there (`SilentModeGate.tsx`).

## Gate width / difficulty ramp simplification (16 Aug 2026)

`scrollSpeed` used to climb with the difficulty ramp. Fixed it instead,
because gate width in px is `scrollSpeed * shape.durationS` — that only
renders a word's own recorded timing accurately if `scrollSpeed` holds
still. Difficulty still climbs via tolerance tightening and rest-interval
shrinking. The player-selectable pace setting (relaxed/normal/fast) was
removed entirely in the same pass — once scrollSpeed stopped varying, pace's
only remaining effect was stretching the rest interval, not enough to
justify a menu control. `baseRestMs`/`restMsFloor` in `tuning.ts` were
doubled at removal to absorb the old "relaxed" default's ×2.0 multiplier.

## TONEder becomes an app tab too (23 Oct 2026, brief 20)

The page's swipe UI moved into one component (`src/toneder/`) used by both
`/tools/tone-test` and a TONEder tab in `/app`. The app tab is standalone (no
stats, XP or DB writes) and gives an upgrade reason: a daily swipe cap (guest
30, free 50, Pro unlimited, `tiers.ts`) and Spoken recordings for Pro only.
The cap is device-local; a guest who clears storage resets it, which is
accepted. Free/Pro were meant to get all 211 published words; that needs a
membership change on the Worker side and waits for Pierre's go-ahead, so every
tier gets the 76 guest-playable words for now.

Follow-up the same day: no membership change was needed. The Worker already
serves free (TOCFL 1–2) and Pro (all levels) more words; the block was
TONEder's guest-only clip ticket. The app tab now uses the game's ticket and a
per-tier pool (guest 76, free 187, Pro 211; all have a Spoken take, checked
live).

Update 24 Oct 2026 (Pierre): Spoken is open to free accounts too in the app's
TONEder; only guests see it locked. The Pro reason is the daily swipe limit.

## One analytics switch, legitimate interest, no voice profile (8 Nov 2026, brief 35)

A player turned "Share game data" off on the PC. A fresh browser window with
the same account sent gameplay events again: the choice lived only in the
browser. While it was off, their `mic` and `run_start` events also stopped, so
the daily report counted them as "never played"
(`docs/reports/account-switch-case-2026-11-08.md`). And the privacy policy
listed gameplay analytics under consent while sharing was on by default,
which under the GDPR is usually not valid consent.

Pierre chose option 1 of three (8 Nov 2026):

- **One kind of analytics, legal basis legitimate interest.** The
  gameplay/global tiers are gone (`EVENT_TIERS` → `APP_EVENT_TYPES`).
- **One switch, "Usage analytics", on by default; off stops every PostHog
  event**, the SDK's own included. It is saved on the account
  (`profiles.usage_analytics`, migration 0034), so it applies on every device
  where the account is signed in. An unsaved browser "off" wins over the
  account (stricter wins) and is written.
- **Voice-profile data is no longer collected:** no `calib_numbers` event, no
  calibration person properties (one `$unset` per browser removes them), no
  `uttMs`/`voicedFrac`/`seeded`/`excMs` on `gate`. Nothing used them.
- **Existing opt-outs are kept:** `toneflap.sharedata.v1 = "off"` now means
  "Usage analytics" off, and code never turns it back on.
- **The first-run "Still in testing" notice is removed.** It described the old
  two-tier split. The first scored run now starts from the silent-mode gate's
  OK, which resumes the AudioContext in its own tap.

Not decided here: deleting the old voice-profile data already in PostHog, and
whether the PostHog browser id needs its own consent in the EU (ePrivacy).

## App events keep PostHog's page, device and session properties (29 Oct 2026, brief 26)

`sanitizeGameProperties` used to drop every `$`-prefixed property on app
events except country geo. That removed `$raw_user_agent`, `$host` and
`$session_id`, so PostHog classed every game event as "Automation" (bot), no
event could be split by site, and session funnels did not work. Confirmed by
capturing `run_start` and `tool_summary` through the real SDK on 29 Oct.

Now a short allowlist (`PH_ALLOW` in `src/analytics/posthog.ts`) passes:
`$host`, `$pathname`, `$referring_domain`, the user agent, browser/OS and
versions, device type, screen and viewport sizes, `$lib`/`$lib_version`,
`$session_id`, `$window_id`, `$insert_id`, `$time`, `$process_person_profile`
and the country geo pair. `$current_url` (a challenge link holds `?n=<name>`),
`$referrer`, `$session_entry_*` and every other `$` key are still dropped.

Why: bot filtering, per-host analysis and a clean before/after measurement of
the login-gate release. Cost: the "closed vocabulary" rule is looser; game
events now carry the user agent and screen sizes. Nothing typed and no full
URL is added. The privacy policy says so (same commit).

## The privacy policy describes what PostHog stores, instead of trimming it (30 Oct 2026)

An audit of live PostHog data found two gaps between the policy and reality:
every event and person holds the full `$ip` and PostHog's city-level GeoIP
(city, region, postcode, lat/long, time zone), and site events (`$pageview`,
`$pageleave`, `$web_vitals`, `landing_cta_clicked`, `newsletter_signup_*`)
carry the full page URL and referrer. `before_send`'s country-only rule never
covered this: PostHog adds GeoIP at ingest, after `before_send`, and site
events are outside `APP_EVENTS`.

Pierre chose to update the policy rather than change the data: the PostHog
project is shared with his other apps (`anonymize_ips` is project-wide), and
full URLs keep campaign and referrer detail for traffic analysis. The policy
now names the IP, the estimated location, full page addresses and the
analytics profile. The Settings toggle is renamed from "Anonymous game data"
to "Share game data", since data stored with an IP is not anonymous under the
GDPR; its help text no longer says "country only".

Revisit if FlappyTone gets its own PostHog project: "Discard client IP data"
plus a country-only GeoIP transformation would let the policy go back to
"approximate country".

## The mic step helps instead of failing, and every visit names its browser (2 Nov 2026, brief 27)

**Evidence.** In the 45 days to 2 Nov, 23 people who asked for the mic never got it working (14 normal browser, 5 Instagram, 3 LINE, 1 Facebook) — more than the login gate had lost. Three patterns, read from the gap between the gate and the `mic` event: a slow denial (the player tapped Block; permanent on Android Chrome), a denial ~1 s after every tap with no prompt (LINE's Android webview cannot ask), and fast denials that cleared on reload (Safari remembers a denial until the page reloads). The "Before you start" screen never mentioned the mic, and the error copy was the same on every device.

**Decided.**
- The gate shows "Allow the microphone" first when the permission is not `granted`, and a blocked mic gets a per-browser fix (iOS: reload first; Android/desktop: the site-settings path; in-app: open in Chrome/Safari) with "Try again" in the tap. On `/app` a blocked or busy mic keeps the player on the gate; it used to send them home with one line of text.
- Inside an app's browser the gate offers the real browser before the first request, with "Continue here" as the second button. It never blocks or redirects, and the Play home prompt keeps its old three apps — the mic notice covers the rest, at the moment it matters.
- `in_app_browser` is now set on every event of every entry, `none` included. Before, it was set only on `/app` and only when Instagram/TikTok/Facebook was detected, so "normal browser" could not be filtered and LINE was invisible.
- The `mic` event says why (`error_name`, `in-use` split out of `unknown`), whether the browser could have prompted (`perm_before`), and how fast it answered (`ms`).

**Rejected.** Awaiting `permissions.query` before `getUserMedia`: an await between the tap and `AudioContext.resume()` risks the iOS gesture (hard rule 4), so the read starts in the tap and is joined after the result. `mic_help` in the gameplay tier: it is UI help, like `inapp_prompt`, so it is global. A UA-parsing dependency: 13 regexes, tested against real PostHog user agents, are enough.

**Privacy.** The policy now names the in-app browser and the mic result (whether it was allowed, the prior state, the time, the error type, the help buttons). Still no audio.

## Extra narrow tunnel, and narrow widths shrink the slope widening too (3 Nov 2026)

**Evidence.** A pro player on Narrow asked for narrower tunnels. A check of the width setting found that Narrow (×0.75) shrank only the base half-height. The timing widening on slopes (`corridorToleranceAt`) stayed the same in chao on every width, so at its widest point Narrow was only 16% tighter than Normal on T2 and 14% on T3, not 25%.

**Decided.**
- New width `extraNarrow`, ×0.55, shown as "extra narrow". Not flown in the Lab yet — fly it before treating 0.55 as tuned.
- On the narrow widths only, the slope widening is multiplied by the width factor too (`corridorWidenScale`, carried on each gate as `widenScale`), so the whole corridor shrinks by the factor. Normal and Wide keep the full widening: it forgives timing, and a wider setting should not forgive less of it.
- `run_start.corridor` and `setting_changed` (`tunnel_width`) can now carry `extraNarrow`.

**Rejected.** Changing Narrow's own factor: it would make the game harder for every current Narrow player without warning. A free slider: more UI and storage, and a player who sets it too tight loses hearts and blames the game.

## One ruler: compare first, go live as one switch (16 Nov 2026, brief 48)

Briefs 42–47 built a new pitch foundation on branch `research/39-pitch-foundation`: a faster listener (line 20 ms late, not 40), target shapes measured on Jane's one ruler, a player grid that keeps learning in play, and a tone reader fitted to that ruler. Everything after the listener sits behind one flag (`tuning().playerRulerV2`) plus the dev shapes switch, so production does not change until a go-live.

- **One switch, not three.** The shapes, the grid and the reader were fitted together; a mix (new shapes, old reader) was never measured. The Lab flips all three at once.
- **Go live is one database write with a backup and a restore** (`npm run golive-shapes`), then `export-fallback` and a build with the flag on. Clip audio does not change.
- **The first tone is not lower.** The release note says "first tone: no change" (Pierre, 16 Nov 2026). Measured: median first-tone target 4.54 → 4.55 chao. The "first tone near 4" idea was withdrawn on 11 Nov (brief 43).
- **Not yet:** the 30 older first-tone words carry a shared lift (re-recording them is no longer required: Pierre, 23 Nov 2026, below); brief 46's pair finder must not ship before a pair-reading fix (first tone read as fourth at voiced joins); `process-clips` must move to the one-ruler path before any new word is published.
- **Go-live prep decisions (Pierre, 23 Nov 2026, brief 51).** (1) The 30 older first-tone words ship with the shared +1.08 chao lift; no re-recording. Why it was listed: they were said at speaking height, so on the one ruler they sit near 3.4, and their audio cue sounds lower than their line. Production already lifts them the same way (its per-tone stretch puts 媽 at 4.68), so shipping the lift changes nothing a player hears or sees for these words. A re-record stays an optional quality step. (2) The tuner (Room → Talk → 媽 → 馬) and quick start look fine on screen (Pierre). (3) `run_end.noiseDb` logs the floor the session used, cap included (the cap comes from the calibration's voice loudness).

## The demo parks its rounds for a new account (17 Nov 2026, brief 50)

**Evidence.** PostHog 3–16 Nov (small numbers, direction only): 21 opened the demo, 17 finished, some replayed up to 15 times. On the end screen 9 tapped retry (most then left), 4 tapped sign up, and all 4 signed up. The replays prove the fun; the end screen is where sign-ups happen. A new account then opened on an empty Progress screen, so the rounds that made them sign up were lost.

**Decided.**
- Every demo round is parked in the browser (`toneflap.demoRuns.v1`, latest 5, 24 h). A new account (created after the first parked round, 10 s slack as `authMode`) imports them on its first /app load as finished runs, through the run outbox and `api/runlog.ts` only. Never the leaderboard or the daily run count. An existing account imports nothing; the key is cleared either way.
- The end screen counts this page load's rounds: rounds 1–2 as before; 3–4 sell "N rounds, best X. Keep them: sign up free." with "One last round"; from 5, no retry, "Sign up to keep playing" and Close.
- The imported rounds keep the day they were played (the outbox entry's `day`), not the signup day.
- This reverses the 7 Nov call that the demo run is not kept. The privacy policy now describes the parked rounds and the import (Pierre approved the wording, 17 Nov 2026).

**Rejected.** Posting through `postRunLog`: it stamps today's date and flushes once per run, and a second flush that starts while the first drain runs can leave a round in the outbox until the next load. Per-account parking: the visitor has no account yet. Importing into an existing account: a returning player's history should not change because someone tried the demo signed out on their browser.

**Check in 2 weeks.** Sign-up rate by demo `round` (`tool_cta_click` `demo_gameover_signup`), and `demo_runs_imported` count.

### Follow-up: three free rounds, a round tracker and running totals (17 Nov 2026)

**Decided (Pierre).** The demo stops at 3 rounds per page load, not 5: three is enough to make a player want more, and the last round's only action is the signup. The score card shows the three rounds as slots (scores, best starred, rounds left empty), so the limit is visible from round 1 and the progress is visible as it fills. From round 2 the tone tiles show the total over all rounds with this round under it, as the real game sums runs. The retry is a real button with a replay icon. The last round adds a true loss line (parked rounds expire after 24 h).

**Why.** Marc Lou's "free credits" pattern: enough to understand the product, a visible limit, then a signup that keeps what was made (his Visualize Habit free tool imports the habits into the paid app, the same shape as the demo import). Alex West's warning applies to measuring it: at our traffic, read the 2-week PostHog numbers as direction only.

**Not done (open).** A browser-wide 3-round cap (stored with the parked rounds). Today a reload resets the count. Claude's view: low cost, and a cap that greets a returning visitor with "no rounds left" is a worse first touch. Pierre to decide.

**Copy and the auth card (17 Nov 2026, Pierre).** The slots read "Demo round N of 3", not "free": the account is free too, so "free round" undersold it. The /app signup card shows its demo thumbnail and "Try a round first" only for a `direct` visitor; one who arrives from a site signup button (`lp_cta`, including the demo's end screen) already chose to sign up and sees the signup alone.

**"Too easy? Try tone pairs" is back, and the saved line is a notice (17 Nov 2026, Pierre).** Brief 29 removed the harder round to give the end screen one job. Pierre wants it back next to the retry: a player who found single tones easy sees the game's depth, and a Tone Pairs round still ends on the same signup card and counts as one of the 3 demo rounds. Cost: one more choice next to the signup. Play home's "Your N demo rounds are saved." is now its pinned notification card (`UpdateBanner`), not a line under the title; PlayHome's brief-49 test now allows that one use and no what's-new banner.

## The tone visualizer tool is the app's Visualiser (24 Nov 2026, brief 53)
- **Why:** the tool looked different from the in-app Visualiser, so visitors could not see what an account gives. Two screens also drifted (the tool's Tone card and its "sounded like" line disagreed).
- **Decision (Pierre):** the page mounts `src/ui/Visualiser.tsx` in tool mode. It shows the free tier's lists (read, never changed), pinned to TOCFL 1; only the first word on screen plays its sound per tone and pair; the others draw their shape and point to signup. Calibration is the lower/higher voice choice only; the mā/mǎ quick calibration is gone. Signed-in browsers get the same view, with "Open the full visualizer" instead of "Sign up".
- **SEO guard:** the page ranks, so only the tool block changed, plus one FAQ answer (calibration) that would otherwise be false. Checked by a before/after prerender diff.
- **Not chosen:** restyling the tool's own screen (keeps two screens); a full view by tier for signed-in visitors (the page would have to read the account first).
