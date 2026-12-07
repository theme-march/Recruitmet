"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { Minus, Plus, ChevronUp, ChevronDown, Maximize2 } from "lucide-react";

/**
 * Themed PDF viewer drawn with pdf.js, so a PDF looks identical in every browser
 * (an <iframe> would show Chrome's black toolbar, Safari's own viewer, etc.).
 */
type PdfDoc = import("pdfjs-dist").PDFDocumentProxy;

let workerReady = false;
async function loadPdfJs() {
  const pdfjs = await import("pdfjs-dist");
  if (!workerReady) {
    pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();
    workerReady = true;
  }
  return pdfjs;
}

const MIN_ZOOM = 0.5;
const MAX_ZOOM = 3;

export function PdfViewer({ src, className, style }: { src: string; className?: string; style?: React.CSSProperties }) {
  const viewportRef = useRef<HTMLDivElement>(null);
  const pagesRef = useRef<HTMLDivElement>(null);
  const [doc, setDoc] = useState<PdfDoc | null>(null);
  const [error, setError] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [width, setWidth] = useState(0);
  const [current, setCurrent] = useState(1);

  // Load the document.
  useEffect(() => {
    let cancelled = false;
    let task: { destroy: () => Promise<void> } | null = null;
    setDoc(null);
    setError(false);
    setCurrent(1);
    (async () => {
      try {
        const pdfjs = await loadPdfJs();
        const loading = pdfjs.getDocument({ url: src });
        task = loading;
        const loaded = await loading.promise;
        if (cancelled) { void loading.destroy(); return; }
        setDoc(loaded);
      } catch {
        if (!cancelled) setError(true);
      }
    })();
    return () => { cancelled = true; if (task) void task.destroy(); };
  }, [src]);

  // Track the available width so pages fit it.
  useEffect(() => {
    const node = viewportRef.current;
    if (!node) return;
    const measure = () => setWidth(node.clientWidth);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  // Draw every page whenever the document, width or zoom changes.
  useEffect(() => {
    if (!doc || !pagesRef.current || width <= 0) return;
    const container = pagesRef.current;
    let cancelled = false;
    const tasks: Array<{ cancel: () => void }> = [];
    (async () => {
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      const fragments: HTMLCanvasElement[] = [];
      for (let number = 1; number <= doc.numPages; number++) {
        const page = await doc.getPage(number);
        if (cancelled) return;
        const base = page.getViewport({ scale: 1 });
        const cssWidth = Math.max(200, (width - 40) * zoom);
        const scale = cssWidth / base.width;
        const viewport = page.getViewport({ scale: scale * ratio });
        const canvas = document.createElement("canvas");
        canvas.width = Math.floor(viewport.width);
        canvas.height = Math.floor(viewport.height);
        canvas.style.width = `${cssWidth}px`;
        canvas.style.height = `${(cssWidth / base.width) * base.height}px`;
        canvas.style.display = "block";
        canvas.style.margin = "0 auto 14px";
        canvas.style.background = "#fff";
        canvas.style.borderRadius = "4px";
        canvas.style.boxShadow = "0 6px 24px rgba(15,23,42,0.14)";
        canvas.dataset.page = String(number);
        const task = page.render({ canvas, viewport });
        tasks.push(task);
        await task.promise.catch(() => undefined);
        if (cancelled) return;
        fragments.push(canvas);
      }
      if (!cancelled) container.replaceChildren(...fragments);
    })();
    return () => { cancelled = true; tasks.forEach((t) => t.cancel()); };
  }, [doc, width, zoom]);

  // Which page is in view.
  const onScroll = useCallback(() => {
    const viewport = viewportRef.current;
    const pages = pagesRef.current?.children;
    if (!viewport || !pages?.length) return;
    const middle = viewport.scrollTop + viewport.clientHeight / 3;
    let active = 1;
    for (let i = 0; i < pages.length; i++) {
      if ((pages[i] as HTMLElement).offsetTop - 20 <= middle) active = i + 1;
    }
    setCurrent(active);
  }, []);

  const goTo = (number: number) => {
    const total = doc?.numPages || 1;
    const target = pagesRef.current?.children[Math.min(Math.max(number, 1), total) - 1] as HTMLElement | undefined;
    if (target && viewportRef.current) viewportRef.current.scrollTo({ top: target.offsetTop - 16, behavior: "smooth" });
  };

  const btn: React.CSSProperties = {
    width: 30, height: 30, borderRadius: 8, border: "1px solid #cbd5e1", background: "#fff", color: "#334155",
    display: "inline-flex", alignItems: "center", justifyContent: "center", cursor: "pointer",
  };
  const total = doc?.numPages || 0;

  return (
    <div className={className} style={{ display: "flex", flexDirection: "column", minHeight: 0, ...style }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 8, padding: "8px 12px", background: "#f8fafc", borderBottom: "1px solid #e2e8f0", flexShrink: 0 }}>
        <button type="button" style={btn} aria-label="Previous page" disabled={current <= 1} onClick={() => goTo(current - 1)}><ChevronUp size={15} /></button>
        <span style={{ fontSize: 12.5, fontWeight: 700, color: "#334155", minWidth: 64, textAlign: "center" }}>
          {total ? `Page ${current} / ${total}` : "—"}
        </span>
        <button type="button" style={btn} aria-label="Next page" disabled={current >= total} onClick={() => goTo(current + 1)}><ChevronDown size={15} /></button>
        <span style={{ width: 1, height: 20, background: "#e2e8f0", margin: "0 6px" }} />
        <button type="button" style={btn} aria-label="Zoom out" disabled={zoom <= MIN_ZOOM} onClick={() => setZoom((z) => Math.max(MIN_ZOOM, +(z - 0.25).toFixed(2)))}><Minus size={15} /></button>
        <span style={{ fontSize: 12.5, fontWeight: 700, color: "#334155", minWidth: 46, textAlign: "center" }}>{Math.round(zoom * 100)}%</span>
        <button type="button" style={btn} aria-label="Zoom in" disabled={zoom >= MAX_ZOOM} onClick={() => setZoom((z) => Math.min(MAX_ZOOM, +(z + 0.25).toFixed(2)))}><Plus size={15} /></button>
        <button type="button" style={btn} aria-label="Fit to width" title="Fit to width" onClick={() => setZoom(1)}><Maximize2 size={14} /></button>
      </div>
      <div ref={viewportRef} onScroll={onScroll} style={{ flex: 1, minHeight: 0, overflow: "auto", background: "#eef0f4", padding: "18px 20px" }}>
        {error ? (
          <div style={{ color: "#b91c1c", fontSize: 14, fontWeight: 600, textAlign: "center", paddingTop: 60 }}>Could not display this PDF.</div>
        ) : !doc ? (
          <div style={{ color: "#475569", fontSize: 14, fontWeight: 600, textAlign: "center", paddingTop: 60 }}>Loading PDF…</div>
        ) : null}
        <div ref={pagesRef} />
      </div>
    </div>
  );
}
