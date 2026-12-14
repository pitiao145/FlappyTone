import { useTier } from "../data/tier.ts";
import { effectiveSpeechStyle } from "../game/settings.ts";
import { ToneCompareView, type Props } from "./ToneCompareView.tsx";

export { ToneKeyPicker, WeekPicker } from "./ToneCompareView.tsx";

/**
 * The weekly tone-compare view for the app, in the player's speech style. The
 * view itself lives in `ToneCompareView.tsx`, free of the tier (and so of
 * Supabase), so the landing page's demo can use it.
 */
export function ToneCompare(props: Props) {
  return <ToneCompareView {...props} style={effectiveSpeechStyle(useTier())} />;
}
