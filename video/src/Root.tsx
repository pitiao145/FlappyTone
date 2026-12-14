import { Composition } from "remotion";
import { Thumbnail, type ThumbnailProps } from "./Thumbnail.tsx";
import { Story, storyFrames, type StoryProps } from "./Story.tsx";
import { CharacterSheet } from "./CharacterSheet.tsx";
import { TONY_STORY_FRAMES, TonyStory } from "./TonyStory.tsx";
import { PARTY_STORY_FRAMES, PartyStory, ThumbParty } from "./PartyStory.tsx";
import { HowTo, howToFrames, type HowToProps } from "./HowTo.tsx";
import { ThumbHowTo } from "./ThumbHowTo.tsx";
import { TalkingHead, cutList, type TalkingHeadProps } from "./TalkingHead.tsx";
import { PhGallery, phGalleryFrames, type PhGalleryProps } from "./PhGallery.tsx";
import { FPS, Promo, SIZE, sections, type PromoProps } from "./Promo.tsx";

/** Studio's default props. A real promo passes its own: `--props=video/props/<name>.json`. */
const defaults: PromoProps = {
  format: "9:16",
  clip: "clips/example.mp4",
  clipSeconds: 28,
  hook: { text: "Your voice flies the bird", sub: "Learn Mandarin tones by singing them" },
  captions: [{ text: "Hear it…", from: 2.6, to: 4.2 }],
  endCard: { title: "FlappyTone", subtitle: "Play free in your browser", cta: "flappytone.com" },
};

export function Root() {
  return (
    <>
    <Composition id="TonyStory" component={TonyStory} fps={FPS} width={1080} height={1920} durationInFrames={TONY_STORY_FRAMES} defaultProps={{ captions: true, voices: true, sfx: true }} />
    <Composition id="PartyStory" component={PartyStory} fps={FPS} width={1080} height={1920} durationInFrames={PARTY_STORY_FRAMES} defaultProps={{ captions: true, voices: true, sfx: true }} />
    <Composition id="ThumbParty" component={ThumbParty} fps={FPS} width={1080} height={1920} durationInFrames={1} />
    <Composition
      id="HowTo"
      component={HowTo}
      fps={FPS}
      width={1080}
      height={1920}
      durationInFrames={300}
      defaultProps={{ scenes: [{ kind: "intro", seconds: 3, title: "FlappyTone" }] } as HowToProps}
      calculateMetadata={({ props }) => ({ durationInFrames: howToFrames(props) })}
    />
    <Composition id="ThumbHowTo" component={ThumbHowTo} fps={FPS} width={1080} height={1920} durationInFrames={1} />
    <Composition id="CharacterSheet" component={CharacterSheet} fps={FPS} width={1080} height={1920} durationInFrames={90} />
    <Composition
      id="Thumbnail"
      component={Thumbnail}
      fps={FPS}
      width={1080}
      height={1920}
      durationInFrames={1}
      defaultProps={{ image: "clips/thumb-bg.png", title: "Fly with your voice", subtitle: "Learn Mandarin tones" } as ThumbnailProps}
    />
    <Composition
      id="Story"
      component={Story}
      fps={FPS}
      width={1080}
      height={1920}
      durationInFrames={300}
      defaultProps={{ scenes: [{ kind: "pip", seconds: 3 }] } as StoryProps}
      calculateMetadata={({ props }) => ({ durationInFrames: storyFrames(props) })}
    />
    <Composition
      id="TalkingHead"
      component={TalkingHead}
      fps={FPS}
      width={1080}
      height={1920}
      durationInFrames={300}
      defaultProps={{ shots: {}, segments: [] } as TalkingHeadProps}
      calculateMetadata={({ props }) => ({ durationInFrames: Math.max(1, cutList(props).total) })}
    />
    <Composition
      id="PhGalleryVertical"
      component={PhGallery}
      fps={30}
      width={1080}
      height={1920}
      durationInFrames={300}
      defaultProps={{ scenes: [], vertical: true } as PhGalleryProps}
      calculateMetadata={({ props }) => ({ durationInFrames: Math.max(1, phGalleryFrames(props)) })}
    />
    <Composition
      id="PhGallery"
      component={PhGallery}
      fps={30}
      width={1920}
      height={1080}
      durationInFrames={300}
      defaultProps={{ scenes: [] } as PhGalleryProps}
      calculateMetadata={({ props }) => ({ durationInFrames: Math.max(1, phGalleryFrames(props)) })}
    />
    <Composition
      id="Promo"
      component={Promo}
      fps={FPS}
      width={1080}
      height={1920}
      durationInFrames={300}
      defaultProps={defaults}
      calculateMetadata={({ props }) => ({
        durationInFrames: sections(props).total,
        ...SIZE[props.format],
      })}
    />
      </>
  );
}
