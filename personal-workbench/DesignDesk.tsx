import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ImagePlus, Monitor, Smartphone, Columns2, AlignJustify, Undo2, Redo2 } from "lucide-react";
import {
  buildStarter,
  colors,
  designOf,
  designs,
  validStarter,
  type Kind,
  type Starter,
} from "./starter";
import { type HistoryButtons } from "./plans";
import { preparePhoto } from "./photo";
import { SaveProject } from "./ProjectFiles";

type Patch = (values: Partial<Starter>, typing?: string) => void;
export function PlanTools({
  kind,
  draft,
  history,
}: {
  kind: Kind;
  draft: Starter;
  history: HistoryButtons;
}) {
  return (
    <div className="file-tools plan-tools">
      <button type="button" className="file-action" disabled={!history.undo} onClick={history.undo}>
        <Undo2 aria-hidden size={17} />
        Undo
      </button>
      <button type="button" className="file-action" disabled={!history.redo} onClick={history.redo}>
        <Redo2 aria-hidden size={17} />
        Redo
      </button>
      <SaveProject kind={kind} draft={draft} />
    </div>
  );
}
export function LiveDraft({
  draft,
  kind,
  htmlOverride,
  viewport,
}: {
  draft: Starter;
  kind: Kind;
  htmlOverride?: string | undefined;
  viewport?: { width: number; height: number };
}) {
  const [phone, setPhone] = useState(false);
  const [copy, setCopy] = useState(draft);
  const [width, setWidth] = useState(0);
  const holder = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = holder.current!;
    const resize = new ResizeObserver(() => setWidth(el.clientWidth));
    resize.observe(el);
    return () => resize.disconnect();
  }, []);
  useEffect(() => {
    const id = window.setTimeout(() => setCopy(draft), 180);
    return () => window.clearTimeout(id);
  }, [draft]);
  const html = useMemo(
    () => htmlOverride ?? (validStarter(copy) ? buildStarter(kind, copy) : ""),
    [kind, copy, htmlOverride],
  );
  const frameWidth = viewport?.width ?? (phone ? 390 : 1100);
  const zoom = Math.min(1, width / frameWidth);
  const height = viewport?.height ?? (phone ? 800 : 900);
  return (
    <aside aria-label="Live design" className="live-draft">
      {!viewport && (
        <div className="desk-top">
          <strong>Live preview</strong>
          <div role="group" aria-label="Live preview size">
            <button
              aria-pressed={!phone}
              onClick={() => setPhone(false)}
              type="button"
              aria-label="Desktop view"
              title="Desktop view"
            >
              <Monitor size={19} aria-hidden />
            </button>
            <button
              aria-pressed={phone}
              onClick={() => setPhone(true)}
              type="button"
              aria-label="Mobile view"
              title="Mobile view"
            >
              <Smartphone size={18} aria-hidden />
            </button>
          </div>
        </div>
      )}
      <div className="draft-ground">
        <div ref={holder} className="draft-holder">
          {html && zoom > 0 ? (
            <div
              className="scaled-draft"
              inert
              style={{ width: frameWidth * zoom, height: height * zoom }}
            >
              <iframe
                sandbox="allow-scripts allow-forms"
                title="Live draft"
                tabIndex={-1}
                srcDoc={html}
                style={{ width: frameWidth, height, transform: "scale(" + zoom + ")" }}
              />
            </div>
          ) : (
            <p className="draft-empty">
              Add a name, description, and at least one line of content to see your design.
            </p>
          )}
        </div>
      </div>
      {!viewport && (
        <p>
          {phone ? "390 px" : "1,100 px"} · Scaled to fit. Use Preview to try the controls and run
          checks.
        </p>
      )}
    </aside>
  );
}
function PhotoPicker({ draft, update }: { draft: Starter; update: Patch }) {
  const file = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const generation = useRef(0);
  const latest = useRef(update);
  useLayoutEffect(() => {
    latest.current = update;
  });
  useLayoutEffect(
    () => () => {
      generation.current++;
    },
    [],
  );
  async function choose(selected?: File) {
    if (!selected) return;
    const id = ++generation.current;
    setError("");
    setBusy(true);
    try {
      const src = await preparePhoto(selected);
      if (id === generation.current) latest.current({ photo: { src, alt: "" }, focal: "Center" });
    } catch (e) {
      if (id === generation.current)
        setError(e instanceof Error ? e.message : "Unable to read this photo.");
    } finally {
      if (id === generation.current) setBusy(false);
    }
  }
  const photo = draft.photo;
  return (
    <div className="photo-edit">
      <input
        ref={file}
        type="file"
        hidden
        accept="image/jpeg,image/png,image/webp"
        aria-label="Cover photo file"
        onChange={(e) => {
          void choose(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
      <div className="file-tools">
        {photo && (
          <img
            alt=""
            src={photo.src}
            style={
              draft.focal === "Fit"
                ? { objectFit: "contain" }
                : { objectPosition: draft.focal ?? "Center" }
            }
          />
        )}
        <button type="button" className="file-action" onClick={() => file.current?.click()}>
          <ImagePlus size={18} aria-hidden />
          {photo ? "Change photo" : "Add cover photo"}
        </button>
        {photo && (
          <button
            type="button"
            onClick={() => {
              generation.current++;
              setBusy(false);
              setError("");
              update({ photo: undefined, focal: undefined });
            }}
          >
            Remove photo
          </button>
        )}
      </div>
      <small>
        JPEG, PNG, or WebP up to 10 MB. A resized copy stays in your draft and downloads.
      </small>
      <div role="status">{busy ? "Preparing photo on this device…" : ""}</div>
      {error && <p role="alert">{error}</p>}
      {photo && (
        <>
          <label>
            Photo description
            <input
              maxLength={200}
              value={photo.alt}
              onChange={(e) => update({ photo: { ...photo, alt: e.target.value } }, "alt")}
              aria-describedby="photo-help"
            />
          </label>
          <small id="photo-help">
            Describe the important detail. Leave blank for a decorative photo.
          </small>
          <label>
            Keep in view
            <select
              value={draft.focal ?? "Center"}
              onChange={(e) => update({ focal: e.target.value as Starter["focal"] })}
            >
              {["Top", "Center", "Bottom"].map((value) => (
                <option key={value}>{value}</option>
              ))}
              <option value="Fit">Entire photo</option>
            </select>
          </label>
        </>
      )}
    </div>
  );
}
export function Appearance({ draft, update }: { draft: Starter; update: Patch }) {
  return (
    <fieldset className="appearance">
      <legend>Design</legend>
      <div className="look-list" role="group" aria-label="Design style">
        {designs.map((name) => (
          <button
            type="button"
            key={name}
            aria-pressed={designOf(draft) === name}
            data-look={name}
            onClick={() => {
              if (designOf(draft) !== name) update({ design: name });
            }}
          >
            <span aria-hidden>Aa</span>
            {name}
          </button>
        ))}
      </div>
      <div className="type-row">
        <label>
          Color palette
          <select
            value={draft.color}
            onChange={(e) => update({ color: e.target.value as Starter["color"] })}
          >
            {Object.keys(colors).map((color) => (
              <option key={color}>{color}</option>
            ))}
          </select>
        </label>
        <label>
          Heading type
          <select
            value={draft.typeface ?? "Original"}
            onChange={(e) =>
              update({ typeface: e.target.value as NonNullable<Starter["typeface"]> })
            }
          >
            <option value="Original">Design default</option>
            <option>Serif</option>
            <option value="Sans">Sans serif</option>
          </select>
        </label>
      </div>
      <div className="layout-options" role="group" aria-label="Layout">
        {(["Flow", "Split"] as const).map((name) => {
          const Icon = name === "Flow" ? AlignJustify : Columns2;
          const active = (draft.layout ?? "Flow") === name;
          return (
            <button
              type="button"
              key={name}
              aria-pressed={active}
              onClick={() => {
                if (!active) update({ layout: name });
              }}
            >
              <Icon aria-hidden size={18} />
              {name}
            </button>
          );
        })}
      </div>
      <small>Split places the introduction beside the content when space allows.</small>
      <PhotoPicker draft={draft} update={update} />
    </fieldset>
  );
}
