/**
 * Product Hunt gallery video (16:9). Landing-page "Sky" look, same tokens as
 * shots-out/ph-gallery/gallery.html: headline on the left, real game footage
 * in chunky ink phones on the right. Every scene is real footage: Pierre's
 * screen recording + mic, the visualiser take, the themes-tour run, real screens.
 * Props: video/props/ph-gallery.json.
 */
import {
  AbsoluteFill,
  Audio,
  Img,
  OffthreadVideo,
  Sequence,
  interpolate,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { loadFont as loadLilita } from "@remotion/google-fonts/LilitaOne";
import { loadFont as loadFigtree } from "@remotion/google-fonts/Figtree";

const { fontFamily: DISPLAY } = loadLilita("normal", { weights: ["400"], subsets: ["latin"] });
const { fontFamily: BODY } = loadFigtree("normal", { weights: ["600", "700"], subsets: ["latin"] });

const T = {
  sky1: "#86d0f2", sky3: "#aee2f8", sky5: "#d7f2fb", cloud: "#ffffff",
  wall: "#2b6e2a", rimHi: "#d3ee86", rim: "#86cf47",
  ink: "#1d3a17", ink2: "#3d5a2f", beak: "#c98a3c", sand: "#dccf8a",
};
export const PH_FPS = 30;
const f = (s: number) => Math.round(s * PH_FPS);

/** One piece of footage inside a phone, played back-to-back with the others. */
export interface Clip {
  src: string;
  /** Source in/out, seconds. Images: `to - from` is the hold. */
  from: number;
  to: number;
  image?: boolean;
  tag?: string;
  volume?: number;
  /** A round face-cam bubble next to the phone. `crop` = [x, y, size] in source px; omit for a whole square video. */
  face?: { src: string; from: number; crop?: [number, number, number]; srcWidth: number };
}
export interface Phone {
  /** Screen width / height of the footage. */
  aspect: number;
  clips: Clip[];
  /** Seconds after the scene starts. */
  delay?: number;
  tilt?: number;
  dy?: number;
  height?: number;
}
export interface Scene {
  bg: "sky" | "forest";
  /** Headline; the word wrapped in *stars* is gold. */
  title: string;
  sub?: string;
  quote?: { text: string; by: string };
  phones: Phone[];
  /** Fixed length; otherwise the longest phone's clips. */
  seconds?: number;
  end?: { url: string; line: string };
}
/** A type, not an interface: Remotion's <Composition> needs props assignable to Record<string, unknown>. */
export type PhGalleryProps = {
  scenes: Scene[];
  music?: string;
  musicVolume?: number;
  /** 9:16 layout (1080×1920): headline on top, phones below, inside TikTok/Reels safe zones. */
  vertical?: boolean;
};

const clipLen = (c: Clip) => c.to - c.from;
const phoneLen = (p: Phone) => (p.delay ?? 0) + p.clips.reduce((a, c) => a + clipLen(c), 0);
export const sceneLen = (s: Scene) => s.seconds ?? Math.max(...s.phones.map(phoneLen));
export const phGalleryFrames = (p: PhGalleryProps) => p.scenes.reduce((a, s) => a + f(sceneLen(s)), 0);

function Hill({ v }: { v: number }) {
  const a = ["M0 92 C450 40 1050 120 1920 60 V170 H0Z", "M0 70 C600 130 1200 30 1920 96 V170 H0Z"][v % 2];
  const b = ["M0 112 C480 70 1080 140 1920 84 V170 H0Z", "M0 98 C630 150 1230 60 1920 118 V170 H0Z"][v % 2];
  return (
    <svg viewBox="0 0 1920 170" preserveAspectRatio="none" style={{ position: "absolute", left: 0, right: 0, bottom: 0, width: "100%", height: 170 }}>
      <path d={a} fill={T.rim} />
      <path d={b} fill={T.wall} />
    </svg>
  );
}

function Title({ text, forest, big, size }: { text: string; forest: boolean; big?: boolean; size?: number }) {
  const parts = text.split("*");
  return (
    <h1 style={{ fontFamily: DISPLAY, fontWeight: 400, fontSize: big ? 150 : size ?? 104, lineHeight: 0.98, margin: 0, textWrap: "balance" as const, color: forest ? T.cloud : T.ink }}>
      {parts.map((p, i) => (i % 2 ? <span key={i} style={{ color: T.beak }}>{p}</span> : <span key={i}>{p}</span>))}
    </h1>
  );
}

function PhoneView({ phone, index, scale = 1 }: { phone: Phone; index: number; scale?: number }) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const delay = f(phone.delay ?? 0);
  const h = Math.round((phone.height ?? 900) * scale);
  const w = Math.round(h * phone.aspect);
  const pop = spring({ frame: frame - delay, fps, config: { damping: 14, mass: 0.7 } });
  let at = delay;
  let current: Clip | undefined;
  for (const c of phone.clips) {
    if (frame >= at && frame < at + f(clipLen(c))) current = c;
    at += f(clipLen(c));
  }
  if (!current && frame >= at) current = phone.clips[phone.clips.length - 1];
  let start = delay;
  return (
    <div
      style={{
        position: "relative",
        transform: `translateY(${(phone.dy ?? 0) + (1 - pop) * 80}px) rotate(${phone.tilt ?? 0}deg) scale(${0.9 + 0.1 * pop})`,
        opacity: frame < delay ? 0 : Math.min(1, pop * 1.5),
      }}
    >
      <div style={{ background: T.ink, borderRadius: h * 0.07, padding: 16, boxShadow: `14px 14px 0 ${T.ink}` }}>
        <div style={{ width: w, height: h, borderRadius: h * 0.055, overflow: "hidden", position: "relative", background: "#000" }}>
          {phone.clips.map((c, i) => {
            const from = start;
            const dur = f(clipLen(c));
            start += dur;
            const last = i === phone.clips.length - 1;
            const style = { width: "100%", height: "100%", objectFit: "cover" as const };
            return (
              <Sequence key={i} from={from} durationInFrames={last ? 100000 : dur} layout="none">
                {c.image ? (
                  <Img src={staticFile(c.src)} style={style} />
                ) : (
                  <OffthreadVideo src={staticFile(c.src)} startFrom={f(c.from)} endAt={last ? undefined : f(c.to)} volume={c.volume ?? 1} style={style} />
                )}
              </Sequence>
            );
          })}
        </div>
      </div>
      {current?.tag ? (
        <div
          key={current.tag}
          style={{
            position: "absolute", bottom: -26, left: "50%", transform: "translateX(-50%)", background: T.sand,
            border: `4px solid ${T.ink}`, borderRadius: 999, padding: "8px 22px", fontFamily: BODY, fontWeight: 700,
            fontSize: 28, color: T.ink, whiteSpace: "nowrap", boxShadow: `4px 4px 0 ${T.ink}`, zIndex: 4,
          }}
        >
          {current.tag}
        </div>
      ) : null}
      {phone.clips.map((c, i) => {
        if (!c.face) return null;
        const from = delay + phone.clips.slice(0, i).reduce((a, x) => a + f(clipLen(x)), 0);
        const D = 250;
        const [cx, cy, size] = c.face.crop ?? [0, 0, c.face.srcWidth];
        const s = D / size;
        return (
          <Sequence key={"face" + i} from={from} durationInFrames={f(clipLen(c))} layout="none">
            <div
              style={{
                position: "absolute", left: -D * 0.62, bottom: 70 + index * 0, width: D, height: D, borderRadius: "50%",
                overflow: "hidden", border: `8px solid ${T.ink}`, boxShadow: `8px 8px 0 ${T.ink}`, background: "#000", zIndex: 5,
              }}
            >
              <OffthreadVideo
                src={staticFile(c.face.src)}
                startFrom={f(c.face.from)}
                muted
                style={{ position: "absolute", left: -cx * s, top: -cy * s, width: c.face.srcWidth * s, maxWidth: "none" }}
              />
            </div>
          </Sequence>
        );
      })}
    </div>
  );
}

function SceneView({ scene, n, vertical }: { scene: Scene; n: number; vertical?: boolean }) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const forest = scene.bg === "forest";
  const tIn = spring({ frame, fps, config: { damping: 16 } });
  const subIn = interpolate(frame, [12, 24], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const end = scene.end;
  return (
    <AbsoluteFill
      style={{
        background: forest ? T.wall : `linear-gradient(180deg, ${T.sky1} 0%, ${T.sky3} 55%, ${T.sky5} 100%)`,
        fontFamily: BODY, color: T.ink, display: "flex", flexDirection: vertical ? "column" : "row", alignItems: vertical ? "stretch" : "center",
      }}
    >
      {!forest ? <Hill v={n} /> : null}
      <div style={{ position: "absolute", left: vertical ? 80 : 126, top: vertical ? 150 : 64, display: "flex", alignItems: "center", gap: 16, fontFamily: DISPLAY, fontSize: 44, color: forest ? T.cloud : T.ink, zIndex: 3 }}>
        {end ? null : <Img src={staticFile("ph-gallery/icon-192.png")} style={{ width: 64, height: 64, borderRadius: 16, border: `4px solid ${T.ink}` }} />}
        {end ? null : "FlappyTone"}
      </div>
      {end ? (
        <AbsoluteFill style={{ alignItems: "center", justifyContent: "center", textAlign: "center", paddingBottom: 120 }}>
          <div style={{ transform: `scale(${0.85 + 0.15 * tIn})`, opacity: tIn, display: "flex", flexDirection: "column", alignItems: "center" }}>
            <Img src={staticFile("ph-gallery/icon-192.png")} style={{ width: 150, height: 150, borderRadius: 36, border: `6px solid ${T.ink}`, boxShadow: `10px 10px 0 ${T.ink}`, marginBottom: 36 }} />
            <Title text={scene.title} forest={false} big />
            <div style={{ marginTop: 34, background: T.ink, color: T.cloud, fontFamily: DISPLAY, fontSize: 64, padding: "14px 46px", borderRadius: 999, boxShadow: `8px 8px 0 ${T.beak}`, opacity: subIn }}>{end.url}</div>
            <p style={{ fontSize: 38, fontWeight: 700, color: T.ink2, marginTop: 40, maxWidth: vertical ? 860 : 1300, lineHeight: 1.35, opacity: subIn }}>{end.line}</p>
          </div>
        </AbsoluteFill>
      ) : (
        <>
          <div style={{ width: vertical ? "100%" : 880, padding: vertical ? "260px 80px 0" : "0 0 0 126px", boxSizing: "border-box", zIndex: 2, transform: `translateX(${(1 - tIn) * -60}px)`, opacity: tIn }}>
            <Title text={scene.title} forest={forest} size={vertical ? 96 : undefined} />
            {scene.sub ? <p style={{ fontSize: 36, lineHeight: 1.4, marginTop: vertical ? 24 : 32, fontWeight: 700, color: T.ink2, maxWidth: vertical ? 900 : 700, opacity: subIn }}>{scene.sub}</p> : null}
            {scene.quote ? (
              <div style={{ marginTop: 32, opacity: subIn }}>
                <p style={{ fontSize: 34, lineHeight: 1.4, fontWeight: 700, color: T.cloud, maxWidth: vertical ? 900 : 700, margin: 0 }}>“{scene.quote.text}”</p>
                <p style={{ fontSize: 26, fontWeight: 700, color: T.rimHi, marginTop: 14 }}>{scene.quote.by}</p>
              </div>
            ) : null}
          </div>
          <div style={vertical ? { flex: 1, display: "flex", justifyContent: "center", alignItems: "center", gap: 20, paddingTop: 30, paddingBottom: 250, zIndex: 2 } : { flex: 1, display: "flex", justifyContent: "center", alignItems: "center", gap: 48, paddingRight: 80, paddingBottom: 20, zIndex: 2 }}>
            {scene.phones.map((p, i) => <PhoneView key={i} phone={p} index={i} scale={vertical ? (scene.phones.length > 1 ? 0.82 : 0.95) : 1} />)}
          </div>
        </>
      )}
    </AbsoluteFill>
  );
}

export function PhGallery(props: PhGalleryProps) {
  const frame = useCurrentFrame();
  const total = phGalleryFrames(props);
  let at = 0;
  const lastStart = total - f(sceneLen(props.scenes[props.scenes.length - 1]));
  const vol = props.musicVolume ?? 0.12;
  return (
    <AbsoluteFill style={{ background: T.sky1 }}>
      {props.scenes.map((s, i) => {
        const from = at;
        at += f(sceneLen(s));
        return (
          <Sequence key={i} from={from} durationInFrames={f(sceneLen(s))}>
            <SceneView scene={s} n={i} vertical={props.vertical} />
          </Sequence>
        );
      })}
      {props.music ? (
        <Audio
          src={staticFile(props.music)}
          volume={(fr) =>
            interpolate(fr, [0, 10, lastStart, lastStart + 15, total - 30, total], [0, vol, vol, vol * 3, vol * 3, 0], {
              extrapolateLeft: "clamp", extrapolateRight: "clamp",
            })
          }
        />
      ) : null}
    </AbsoluteFill>
  );
}
