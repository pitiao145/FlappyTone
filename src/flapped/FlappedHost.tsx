/**
 * Loads the signed-in player's numbers and shows their Flapped story
 * (brief 64). Lazy-loaded by GameApp, so none of the story is in the game's
 * first chunk.
 */
import { useEffect, useState } from "react";
import { loadFlappedStats } from "../data/flapped.ts";
import type { SpeechStyle } from "../game/words.ts";
import { FlappedStory, type FlappedSource } from "./FlappedStory.tsx";
import type { FlappedStats } from "./stats.ts";
import "./flapped.css";

interface Props {
  year: number;
  isPro: boolean;
  style: SpeechStyle;
  source: FlappedSource;
  onClose: () => void;
  onPlay: () => void;
}

export default function FlappedHost({ year, isPro, style, source, onClose, onPlay }: Props) {
  const [stats, setStats] = useState<FlappedStats | null | undefined>(undefined);
  useEffect(() => {
    let live = true;
    void loadFlappedStats({ isPro, style }).then((s) => {
      if (live) setStats(s);
    });
    return () => {
      live = false;
    };
  }, [isPro, style]);
  useEffect(() => {
    if (stats === null) onClose();
  }, [stats, onClose]);

  if (!stats) {
    return (
      <div className="flapped" aria-busy="true">
        <div className="fl-frame fl-loading">
          <img src="/Bird-hor-no-halo.png" alt="" className="fl-loading-bird" />
        </div>
      </div>
    );
  }
  return <FlappedStory stats={stats} year={year} source={source} onClose={onClose} onPlay={onPlay} />;
}
