import { corridorChaoAt, shapeForTone } from "../game/gates.ts";
import type { Tone } from "../game/gates.ts";
import type { SandhiTone } from "../game/sandhi.ts";

/** Samples used by the inline contour sparklines. */
const SPARK_STEPS = 24;
const SPARK_W = 56;
const SPARK_H = 26;
/** Where the half-third stops following the 3rd-tone dip and stays low. */
const HALF3_LOW_T = 0.55;

/** The spark's polyline points ("x,y x,y ...") in a `width` x `height` box. */
export function sparkPoints(
  tone: Tone | Extract<SandhiTone, "half3">,
  width = SPARK_W,
  height = SPARK_H,
): string {
  return Array.from({ length: SPARK_STEPS + 1 }, (_, i) => {
    const t = i / SPARK_STEPS;
    // Half-third: the 3rd tone's own dip, held low where the rise would start.
    const chao =
      tone === "half3"
        ? corridorChaoAt(shapeForTone(3), Math.min(t, HALF3_LOW_T))
        : corridorChaoAt(shapeForTone(tone), t);
    const x = 2 + t * (width - 4);
    // chao 1 at the bottom, 5 at the top.
    const y = height - 3 - ((chao - 1) / 4) * (height - 6);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  }).join(" ");
}

/**
 * The tone's shape, drawn from the same polyline the corridor is drawn from.
 *
 * A written cue ("dip low, then rise") describes a shape; this *is* the shape,
 * and it is the shape the player will be asked to fly. Reading them side by
 * side is most of what the How-to screen is for, and it is what makes the
 * landing page's claim ("the corridor is the tone mark") checkable at a glance.
 *
 * Stroked in `currentColor` so the caller sets the colour from the tokens.
 */
export function ContourSpark({
  tone,
  width = SPARK_W,
  height = SPARK_H,
}: {
  /** A citation tone, or "half3": the 3rd tone's dip with no rise. */
  tone: Tone | Extract<SandhiTone, "half3">;
  width?: number;
  height?: number;
}) {
  const points = sparkPoints(tone, width, height);
  return (
    <svg
      className="contour-spark"
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      aria-hidden="true"
    >
      <polyline
        points={points}
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinejoin="round"
        strokeLinecap="round"
      />
    </svg>
  );
}
