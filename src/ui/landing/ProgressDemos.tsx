import { lazy, Suspense, useMemo, useState } from "react";
import type { Tone } from "../../game/gates.ts";
import { capFirst, keyName, TONE_NAME } from "../../game/comeBack.ts";
import { ToneCompareView, ToneKeyPicker } from "../ToneCompareView.tsx";
import { ToneMarkIcon } from "../toneIcons.tsx";
import { TONE_LINE_COLOR } from "../toneColors.ts";
import {
  DEMO_ACCURACY,
  DEMO_PAIRS,
  DEMO_PERIOD_LABEL,
  DEMO_PERIOD_NOTE,
  DEMO_TONES,
  demoShapeRows,
  demoTrend,
  type DemoPeriod,
} from "./progressMock.ts";

/**
 * Landing → "Watch your tones improve": the Progress tab's three views, live
 * and clickable, on example data (`progressMock.ts`). The real app components
 * where they take data as props (the weekly compare, the tone picker, the
 * trend chart); the accuracy list copies Progress.tsx's markup. Wrapped in
 * `.progress-screen` so the app's Progress styles apply. No account, no
 * network, no analytics.
 */

const AccuracyProgressChart = lazy(() =>
  import("../AccuracyProgressChart.tsx").then((m) => ({ default: m.AccuracyProgressChart })),
);

/** Your tones week by week: pick a tone or pair, a week, and how far back to compare. */
export function ShapeDemo() {
  const rows = useMemo(() => demoShapeRows("textbook"), []);
  return (
    <div className="progress-screen pg-demo">
      <section className="progress-card sticker-card">
        <div className="progress-card-header">
          <h3>Your tones, week by week</h3>
        </div>
        <ToneCompareView mode="pro" rows={rows} style="textbook" demo />
      </section>
    </div>
  );
}

const PERIODS: DemoPeriod[] = ["last5", "last50", "all"];

/** Accuracy per tone and pair, for the last 5 runs, last 50 or all time. */
export function AccuracyDemo() {
  const [period, setPeriod] = useState<DemoPeriod>("all");
  const acc = DEMO_ACCURACY[period];
  return (
    <div className="progress-screen pg-demo">
      <section className="progress-card sticker-card">
        <div className="progress-card-header">
          <h3>Accuracy per tone</h3>
        </div>
        <div className="tone-pills" role="group" aria-label="Period">
          {PERIODS.map((p) => (
            <button
              key={p}
              type="button"
              className={`tone-pill${period === p ? " tone-pill-active" : ""}`}
              aria-pressed={period === p}
              onClick={() => setPeriod(p)}
            >
              {DEMO_PERIOD_LABEL[p]}
            </button>
          ))}
        </div>
        <p className="note">{DEMO_PERIOD_NOTE[period]}</p>
        <div className="breakdown">
          {DEMO_TONES.map((t) => (
            <div className="breakdown-row" key={t} aria-label={`${capFirst(TONE_NAME[t])}: ${acc.tones[t]}%`}>
              <span className="syllable acc-tone-icon" aria-hidden>
                <span style={{ color: TONE_LINE_COLOR[t] }}>
                  <ToneMarkIcon tone={t} className="tone-mark-icon" />
                </span>
              </span>
              <span className="bar">
                <span className="bar-fill" style={{ width: `${acc.tones[t]}%`, background: TONE_LINE_COLOR[t] }} aria-hidden />
              </span>
              <span className="pct">{acc.tones[t]}%</span>
            </div>
          ))}
        </div>
        <p className="acc-subhead">Tone pairs</p>
        <div className="breakdown">
          {DEMO_PAIRS.map((key) => {
            const tones = key.split("-").map(Number) as [Tone, Tone];
            return (
              <div className="breakdown-row" key={key} aria-label={`${capFirst(keyName(key))}: ${acc.pairs[key]}%`}>
                <span className="syllable acc-tone-icon" aria-hidden>
                  {tones.map((t, i) => (
                    <span key={i} style={{ color: TONE_LINE_COLOR[t] }}>
                      <ToneMarkIcon tone={t} className="tone-mark-icon" />
                    </span>
                  ))}
                </span>
                <span className="bar">
                  <span
                    className="bar-fill"
                    style={{
                      width: `${acc.pairs[key]}%`,
                      background: `linear-gradient(90deg, ${TONE_LINE_COLOR[tones[0]]}, ${TONE_LINE_COLOR[tones[1]]})`,
                    }}
                    aria-hidden
                  />
                </span>
                <span className="pct">{acc.pairs[key]}%</span>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}

/** Accuracy for one tone or pair, day by day. */
export function TrendDemo() {
  const trend = useMemo(() => demoTrend(), []);
  const [key, setKey] = useState("3");
  return (
    <div className="progress-screen pg-demo">
      <section className="progress-card sticker-card">
        <div className="progress-card-header">
          <h3>Accuracy progress</h3>
        </div>
        <p className="note">Tone accuracy per day, from every run.</p>
        <ToneKeyPicker keys={[...DEMO_TONES.map(String), ...DEMO_PAIRS]} active={key} onPick={setKey} />
        <Suspense fallback={<div className="acc-chart acc-chart-loading" aria-hidden />}>
          <AccuracyProgressChart
            subject={keyName(key)}
            color={TONE_LINE_COLOR[Number(key[0]) as Tone]}
            labels={trend.labels}
            data={trend.series[key]}
            example
          />
        </Suspense>
      </section>
    </div>
  );
}
