/**
 * The example Flapped story a signed-out visitor sees from a shared card
 * (brief 64), labelled "Example" on every slide. "Make mine" or closing it
 * hands over to the auth screen; the `flapped` param survives sign-up
 * (`authGate.ts` KEPT_PARAMS), so the new account lands on its own story.
 */
import { FlappedStory } from "./FlappedStory.tsx";
import { EXAMPLE_STATS } from "./slides.ts";

export default function FlappedExample({ year, onDone }: { year: number; onDone: () => void }) {
  return <FlappedStory stats={EXAMPLE_STATS} year={year} example source="example" onClose={onDone} onSignUp={onDone} />;
}
