"use client";

import { useEffect, useRef, useState } from "react";
import { preparePhotoBackground } from "@/lib/photo-background";
import { resizePassportPhoto, passportPhotoCrop, movePassportPhoto, DEFAULT_PHOTO_POSITION } from "@/lib/passport-photo";

export function PassportPhotoDialog({ file, onConfirm, onCancel }: {
  file: File;
  onConfirm: (file: File) => Promise<void>;
  onCancel: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const cropRef = useRef<HTMLDivElement>(null);
  const pointer = useRef<{ id: number; x: number; y: number } | null>(null);
  const [dragging, setDragging] = useState(false);
  const [dimensions, setDimensions] = useState<{ width: number; height: number } | null>(null);
  const [position, setPosition] = useState(DEFAULT_PHOTO_POSITION);
  const [preview, setPreview] = useState("");
  const [backgroundColor, setBackgroundColor] = useState("#ffffff");
  const [replaceBackground, setReplaceBackground] = useState(false);
  const [strength, setStrength] = useState(45);
  const [edgeCleanup, setEdgeCleanup] = useState(2);
  const [sample, setSample] = useState<{ x: number; y: number } | undefined>();
  const [sampling, setSampling] = useState(false);
  const [prepared, setPrepared] = useState<{ key: string; file: File; url: string } | null>(null);
  const backgroundKey = JSON.stringify([backgroundColor, strength, edgeCleanup, sample]);
  const [backgroundError, setBackgroundError] = useState("");
  const backgroundReady = !replaceBackground || prepared?.key === backgroundKey;
  const editedPreview = replaceBackground && prepared?.key === backgroundKey ? prepared.url : preview;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    const url = URL.createObjectURL(file);
    setPreview(url);
    setPosition(DEFAULT_PHOTO_POSITION);
    setDimensions(null);
    const dialog = dialogRef.current!;
    dialog.showModal();
    return () => { URL.revokeObjectURL(url); dialog.close(); };
  }, [file]);

  useEffect(() => {
    setPrepared(null);
    if (!replaceBackground) { setBackgroundError(""); return; }
    let cancelled = false;
    let madeUrl: string | undefined;
    setBackgroundError("");
    const timer = setTimeout(() => {
      void preparePhotoBackground(file, { color: backgroundColor, strength, edgeCleanup, sample })
        .then(edited => {
          if (cancelled) return;
          madeUrl = URL.createObjectURL(edited);
          setPrepared({ key: backgroundKey, file: edited, url: madeUrl });
        })
        .catch(reason => { if (!cancelled) setBackgroundError(reason instanceof Error ? reason.message : "Could not update background."); });
    }, 150);
    return () => { cancelled = true; clearTimeout(timer); if (madeUrl) URL.revokeObjectURL(madeUrl); };
  }, [file, replaceBackground, backgroundKey, backgroundColor, strength, edgeCleanup, sample]);

  function changeColor(color: string) { setBackgroundColor(color); setReplaceBackground(true); }

  const crop = dimensions ? passportPhotoCrop(dimensions.width, dimensions.height, position) : null;
  useEffect(() => {
    const frame = cropRef.current;
    if (!frame || !dimensions || busy) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? frame.clientHeight : 1;
      const dx = event.deltaX * unit;
      const dy = event.deltaY * unit;
      if (event.ctrlKey || event.metaKey) {
        setPosition(current => ({ ...current, zoom: Math.min(3, Math.max(1, current.zoom * Math.exp(-dy * 0.01))) }));
      } else {
        const rect = frame.getBoundingClientRect();
        setPosition(current => movePassportPhoto(dimensions.width, dimensions.height, current, event.shiftKey ? -dy : -dx, event.shiftKey ? 0 : -dy, rect.width, rect.height));
      }
    };
    frame.addEventListener("wheel", onWheel, { passive: false });
    return () => frame.removeEventListener("wheel", onWheel);
  }, [dimensions, busy]);

  function move(dx: number, dy: number) {
    if (!dimensions || busy || !cropRef.current) return;
    const rect = cropRef.current.getBoundingClientRect();
    setPosition(current => movePassportPhoto(dimensions.width, dimensions.height, current, dx, dy, rect.width, rect.height));
  }

  async function choose(resize: boolean) {
    if (busy || (resize && !backgroundReady)) return;
    setBusy(true);
    setError("");
    try { await onConfirm(resize ? await resizePassportPhoto(replaceBackground && prepared ? prepared.file : file, position, backgroundColor) : file); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Could not prepare photo."); }
    finally { setBusy(false); }
  }

  return <dialog ref={dialogRef} className="passport-photo-choice" aria-labelledby="passport-photo-choice-title"
    onCancel={event => { event.preventDefault(); if (!busy) onCancel(); }}>
    <h3 id="passport-photo-choice-title">Make this a passport size photo?</h3>
    <p>Is your photo already the right size? Choose Yes to automatically crop and resize it, or No to keep the original.</p>
    <div className="passport-photo-choice-previews">
      <figure><div>{preview && <img src={preview} alt="Original uploaded photo" style={{ cursor: sampling ? "crosshair" : undefined }} onClick={event => {
        if (!sampling || !dimensions) return;
        const rect = event.currentTarget.getBoundingClientRect();
        const scale = Math.min(rect.width / dimensions.width, rect.height / dimensions.height);
        const x = (event.clientX - rect.left - (rect.width - dimensions.width * scale) / 2) / (dimensions.width * scale);
        const y = (event.clientY - rect.top - (rect.height - dimensions.height * scale) / 2) / (dimensions.height * scale);
        if (x < 0 || y < 0 || x > 1 || y > 1) return;
        setSample({ x, y }); setSampling(false); setReplaceBackground(true);
      }} onLoad={event => setDimensions({ width: event.currentTarget.naturalWidth, height: event.currentTarget.naturalHeight })} />}</div><figcaption>Original photo</figcaption></figure>
      <figure>
        <div ref={cropRef} style={{ backgroundColor }} className={`passport-photo-choice-crop${dragging ? " is-dragging" : ""}`}
          role="group" tabIndex={busy ? -1 : 0} aria-label="Photo crop. Drag or use arrow keys to reposition."
          aria-describedby="passport-photo-crop-help"
          onPointerDown={event => {
            if (busy || !dimensions || event.button !== 0) return;
            event.preventDefault();
            event.currentTarget.focus();
            event.currentTarget.setPointerCapture(event.pointerId);
            pointer.current = { id: event.pointerId, x: event.clientX, y: event.clientY };
            setDragging(true);
          }}
          onPointerMove={event => {
            const previous = pointer.current;
            if (!previous || previous.id !== event.pointerId) return;
            move(event.clientX - previous.x, event.clientY - previous.y);
            pointer.current = { id: event.pointerId, x: event.clientX, y: event.clientY };
          }}
          onPointerUp={event => {
            if (pointer.current?.id !== event.pointerId) return;
            pointer.current = null; setDragging(false);
            if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
          }}
          onLostPointerCapture={() => { pointer.current = null; setDragging(false); }}
          onPointerCancel={() => { pointer.current = null; setDragging(false); }}
          onKeyDown={event => {
            const delta: Record<string, [number, number]> = { ArrowLeft: [-10, 0], ArrowRight: [10, 0], ArrowUp: [0, -10], ArrowDown: [0, 10] };
            if (delta[event.key]) { event.preventDefault(); move(...delta[event.key]); }
          }}>
          {preview && crop && dimensions && <img src={editedPreview} draggable={false} alt="Passport photo crop preview" style={{
            position: "absolute", maxWidth: "none", width: `${dimensions.width / crop.width * 100}%`, height: `${dimensions.height / crop.height * 100}%`,
            left: `${-crop.x / crop.width * 100}%`, top: `${-crop.y / crop.height * 100}%`,
          }} />}
        </div>
        <figcaption>35 × 45 mm · 413 × 531 px</figcaption>
      </figure>
    </div>
    <div className="passport-photo-crop-controls">
      <label htmlFor="passport-photo-zoom">Zoom {Math.round(position.zoom * 100)}%</label>
      <input id="passport-photo-zoom" type="range" min="1" max="3" step="0.01" value={position.zoom} disabled={busy} onChange={event => setPosition(current => ({ ...current, zoom: Number(event.target.value) }))} />
      <button type="button" disabled={busy} onClick={() => setPosition(DEFAULT_PHOTO_POSITION)}>Reset crop</button>
    </div>
    <fieldset className="passport-photo-background-controls" disabled={busy}>
      <legend>Background color</legend>
      <div className="passport-photo-background-colors">
        {[{ color: "#ffffff", label: "White" }, { color: "#d4deef", label: "Light blue" }, { color: "#4389d9", label: "Blue" }, { color: "#eeeeee", label: "Light grey" }].map(option => (
          <button key={option.color} type="button" aria-pressed={backgroundColor === option.color} onClick={() => changeColor(option.color)}>
            <span style={{ background: option.color }} />{option.label}
          </button>
        ))}
        <label>Custom <input aria-label="Custom background color" type="color" value={backgroundColor} onChange={event => changeColor(event.target.value)} /></label>
      </div>
      <label><input type="checkbox" checked={replaceBackground} onChange={event => setReplaceBackground(event.target.checked)} /> Replace the photo background too</label>
      {replaceBackground && <>
        <div className="passport-photo-crop-controls">
          <label htmlFor="photo-background-strength">Background adjustment</label>
          <input id="photo-background-strength" type="range" min="5" max="150" value={strength} onChange={event => setStrength(Number(event.target.value))} />
          <button type="button" aria-pressed={sampling} onClick={() => setSampling(current => !current)}>{sampling ? "Cancel picking" : "Pick background from photo"}</button>
        </div>
        <div className="passport-photo-crop-controls">
          <label htmlFor="photo-edge-cleanup">Hair edge cleanup</label>
          <input id="photo-edge-cleanup" type="range" min="0" max="4" step="1" value={edgeCleanup} onChange={event => setEdgeCleanup(Number(event.target.value))} />
        </div>
        <small>{sampling ? "Click a background area in the Original photo." : "Best for plain backgrounds. Adjust the slider and check hair and clothing in the preview."}</small>
        <p role="status">{backgroundError || (!backgroundReady ? "Updating background…" : "Background preview ready.")}</p>
      </>}
      <button type="button" onClick={() => { setReplaceBackground(false); setBackgroundColor("#ffffff"); setStrength(45); setEdgeCleanup(2); setSample(undefined); setSampling(false); }}>Reset background</button>
    </fieldset>
    <p id="passport-photo-crop-help" className="passport-photo-choice-hint">Drag the crop preview with your mouse or trackpad to move the photo. Move up, down, left or right even at 100% zoom. Uncovered edges use your chosen background color.</p>
    {error && <p role="alert">{error}</p>}
    <div className="passport-photo-choice-actions">
      <button type="button" disabled={busy} onClick={onCancel}>Cancel</button>
      <button type="button" disabled={busy} onClick={() => void choose(false)}>No, use original</button>
      <button type="button" disabled={busy || !backgroundReady} data-action-ui="primary" onClick={() => void choose(true)}>{busy ? "Preparing photo…" : "Yes, make passport size"}</button>
    </div>
  </dialog>;
}
