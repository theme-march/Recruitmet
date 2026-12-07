"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Download, FileText, Printer, RotateCw, UploadCloud, X, ZoomIn, ZoomOut } from "lucide-react";
import { printDocument } from "@/lib/print-document";
import { imageToPdfUrl } from "@/lib/image-to-pdf";
import { ScanImagePreview } from "./scan-image-preview";
import "../modules/workflow-record-history.css";

/**
 * The one "Scanned … Copy" viewer used across the project: title, file name, zoom / rotate / print / download,
 * an image or PDF preview and a details block underneath.
 */
export function ScanViewerDialog({
  title,
  subtitle,
  url,
  pdf,
  fileName,
  tabs,
  onClose,
  onReplace,
  replaceLabel,
  children,
}: {
  title: string;
  subtitle?: string;
  url?: string;
  pdf?: boolean;
  fileName?: string;
  tabs?: { value: string; label: string; active: boolean; onSelect: () => void }[];
  onClose: () => void;
  onReplace?: () => void;
  replaceLabel?: string;
  children?: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [zoom, setZoom] = useState(1);
  const [rotation, setRotation] = useState(0);
  useEffect(() => {
    const dialog = ref.current!;
    if (!dialog.open) dialog.showModal();
    return () => dialog.close();
  }, []);
  useEffect(() => { setZoom(1); setRotation(0); }, [url]);

  // Images are wrapped in a one-page PDF so they open in the browser's PDF viewer like any uploaded PDF.
  const [pdfUrl, setPdfUrl] = useState<string | null>(null);
  const [pdfFailed, setPdfFailed] = useState(false);
  useEffect(() => {
    setPdfUrl(null);
    setPdfFailed(false);
    if (!url || pdf) return;
    let live = true;
    let made: string | null = null;
    imageToPdfUrl(url, title)
      .then((blobUrl) => { made = blobUrl; if (live) setPdfUrl(blobUrl); else URL.revokeObjectURL(blobUrl); })
      .catch(() => { if (live) setPdfFailed(true); });
    return () => { live = false; if (made) URL.revokeObjectURL(made); };
  }, [url, pdf, title]);

  const viewerAsPdf = Boolean(pdf) || Boolean(pdfUrl);
  const image = Boolean(url) && !viewerAsPdf;
  const sandbox = url && /^https?:/i.test(url) ? "" : undefined;
  return (
    <dialog
      ref={ref}
      className="stage-record-dialog stage-scan-dialog doc-viewer-modal"
      aria-labelledby="scan-viewer-title"
      onCancel={(event) => { event.preventDefault(); onClose(); }}
      onClick={(event) => { if (event.target === ref.current) onClose(); }}
    >
      <header className="doc-viewer-header">
        <div className="stage-scan-title">
          <div className="doc-type-icon"><FileText size={20} /></div>
          <div>
            <h3 id="scan-viewer-title">{title}</h3>
            {subtitle && <p>{subtitle}</p>}
            {tabs && tabs.length > 1 && (
              <div className="passport-tab-group" style={{ marginTop: 6 }}>
                {tabs.map((tab) => (
                  <button key={tab.value} type="button" onClick={tab.onSelect} className={`passport-tab-btn${tab.active ? " is-active" : ""}`}>{tab.label}</button>
                ))}
              </div>
            )}
          </div>
        </div>
        <div className="doc-viewer-controls">
          {image && pdfFailed && <span className="hover-zoom-badge">Hover to zoom</span>}
          {url && <>
            <button type="button" className="ctrl-btn" title="Zoom in" aria-label="Zoom in" disabled={zoom >= 3} onClick={() => setZoom((v) => Math.min(3, v + 0.25))}><ZoomIn size={16} /></button>
            <button type="button" className="ctrl-btn" title="Zoom out" aria-label="Zoom out" disabled={zoom <= 0.5} onClick={() => setZoom((v) => Math.max(0.5, v - 0.25))}><ZoomOut size={16} /></button>
            <button type="button" className="stage-zoom-reset" title="Reset zoom" aria-label="Reset zoom" onClick={() => { setZoom(1); setRotation(0); }}>{Math.round(zoom * 100)}%</button>
            {image && pdfFailed && <button type="button" className="ctrl-btn" title="Rotate 90°" aria-label="Rotate 90 degrees" onClick={() => setRotation((v) => (v + 90) % 360)}><RotateCw size={16} /></button>}
            <button type="button" className="ctrl-btn" title="Print" aria-label="Print" onClick={() => printDocument(pdfUrl || url, { title, rotation, pdf: viewerAsPdf })}><Printer size={16} /></button>
          </>}
          {onReplace && (
            <button type="button" className="ctrl-btn replace-btn" onClick={onReplace} title={url ? "Replace scan" : "Attach scan"}>
              <UploadCloud size={15} /><span>{replaceLabel || (url ? "Replace Scan" : "Attach Scan")}</span>
            </button>
          )}
          {url && <a className="ctrl-btn" title="Download" aria-label="Download" href={url.replace(/\?inline=1$/, "")} download={fileName || title}><Download size={16} /></a>}
          <button type="button" autoFocus className="ctrl-btn close" aria-label="Close" onClick={onClose}><X size={18} /></button>
        </div>
      </header>
      <div className="stage-scan-scroll" role="region" aria-label="Document preview" tabIndex={0}>
        <div className="stage-scan-sheet" style={{ width: `${100 * zoom}%` }}>
          <div className="stage-scan-content" style={{ zoom }}>
            {image && pdfFailed && <ScanImagePreview url={url!} title={title} rotation={rotation} />}
            {image && !pdfFailed && <div className="passport-preview-empty" style={{ padding: "48px 16px", textAlign: "center" }}><div className="passport-empty-sub">Opening document…</div></div>}
            {url && pdf && <iframe className="doc-iframe" title={title} src={url.includes("#") || /^(data|blob):/i.test(url) ? url : `${url}#navpanes=0&view=FitH`} sandbox={sandbox} />}
            {pdfUrl && <iframe className="doc-iframe" title={title} src={`${pdfUrl}#navpanes=0&view=FitH`} />}
            {!url && (
              <div className="passport-preview-empty" style={{ padding: "48px 16px", textAlign: "center" }}>
                <FileText size={38} className="passport-empty-icon" />
                <div className="passport-empty-title">No scan attached yet</div>
                {onReplace && <div className="passport-empty-sub">Use “Attach Scan” above to upload the document.</div>}
              </div>
            )}
            {children && <div className="stage-scan-details">{children}</div>}
          </div>
        </div>
      </div>
    </dialog>
  );
}

/** A scan served from a URL whose type may not be known: asks the server whether it is a PDF, then shows the shared viewer. */
export function RemoteScanViewer({ url, title, name, mimeType, onClose }: {
  url: string; title: string; name?: string; mimeType?: string; onClose: () => void;
}) {
  const known = mimeType ? /pdf/i.test(mimeType) : /\.pdf($|\?)/i.test(name || "") ? true : undefined;
  const [pdf, setPdf] = useState<boolean | undefined>(known);
  useEffect(() => {
    if (known !== undefined || /^(data|blob):/i.test(url)) { if (/^data:/i.test(url)) setPdf(/application\/pdf/i.test(url)); return; }
    let live = true;
    fetch(url, { method: "HEAD" })
      .then((res) => { if (live) setPdf(/pdf/i.test(res.headers.get("content-type") || "")); })
      .catch(() => { if (live) setPdf(false); });
    return () => { live = false; };
  }, [url, known]);
  if (pdf === undefined) return null;
  return <ScanViewerDialog title={title} subtitle={name} url={url} pdf={pdf} fileName={name} onClose={onClose} />;
}
