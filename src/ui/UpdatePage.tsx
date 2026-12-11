import type { UpdateNote } from "./homeNotices.ts";

function niceDate(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("en", { day: "numeric", month: "short", year: "numeric" });
}

/** A product update's recap: title, date + version, a few points. Opened from the bell. */
export function UpdatePage({ title, update, onBack }: { title: string; update: UpdateNote; onBack: () => void }) {
  return (
    <div className="screen update-screen">
      <h2>{title}</h2>
      <p className="update-meta">
        {niceDate(update.date)} · v{update.version}
      </p>
      <p>{update.summary}</p>
      <ul>
        {update.points.map((p) => (
          <li key={p}>{p}</li>
        ))}
      </ul>
      <button type="button" className="primary" onClick={onBack}>
        Back to Play
      </button>
    </div>
  );
}
