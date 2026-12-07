"use client";

import { useEffect, useRef, useState } from "react";
import type { WorkflowOCRField } from "@/lib/ocr/workflow-fields";

type Control = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;

/** Custom stage fields carry printed-label hints in data-ocr-aliases ("A|B") and data-ocr-nth. */
function readOcrHints(element: Control): Pick<WorkflowOCRField, "aliases" | "nth" | "extractor"> {
  const aliases = (element.dataset.ocrAliases || "").split("|").map(a => a.trim()).filter(Boolean).slice(0, 12);
  const nth = element.dataset.ocrNth === undefined ? NaN : Number(element.dataset.ocrNth);
  const extractor = element.dataset.ocrExtractor;
  return {
    ...(aliases.length ? { aliases } : {}),
    ...(Number.isInteger(nth) && nth >= 0 && nth <= 5 ? { nth } : {}),
    ...(extractor && /^ruInvitation\.[A-Za-z]{1,30}$/.test(extractor) ? { extractor } : {}),
  };
}

export function useWorkflowDocumentOCR(fileId: string, onBusy: (busy: boolean) => void) {
  const [scanning, setScanning] = useState(false);
  const [notice, setNotice] = useState("");
  const controller = useRef<AbortController | null>(null);
  useEffect(() => () => { controller.current?.abort(); }, []);

  async function scan(file: File, form: HTMLFormElement | null) {
    if (!form || controller.current) return;
    const controls = Array.from(form.elements).filter((element): element is Control =>
      (element instanceof HTMLInputElement && ["text", "number", "date", "datetime-local"].includes(element.type)) ||
      element instanceof HTMLSelectElement || element instanceof HTMLTextAreaElement
    ).filter(element => element.name && !element.disabled && !("readOnly" in element && element.readOnly));
    const fields: WorkflowOCRField[] = controls.map(element => {
      const label = element.labels?.[0]?.cloneNode(true) as HTMLElement | undefined;
      label?.querySelectorAll("input,select,textarea").forEach(child => child.remove());
      return {
        name: element.name,
        label: (label?.textContent?.trim() || element.name).replace(/\s+/g, " ").slice(0, 200),
        type: element instanceof HTMLSelectElement ? "select" : element instanceof HTMLInputElement ? element.type as WorkflowOCRField["type"] : "text",
        ...(element instanceof HTMLSelectElement ? { options: Array.from(element.options).map(option => option.value).filter(Boolean) } : {}),
        ...readOcrHints(element),
      };
    });
    if (!fields.length) { setNotice("No text fields to fill in this stage."); return; }
    const initial = new Map(controls.map(control => [control, control.value]));
    const abort = new AbortController();
    controller.current = abort;
    setScanning(true); onBusy(true); setNotice("");
    const timer = setTimeout(() => abort.abort(), 115_000);
    try {
      const body = new FormData();
      body.set("file", file); body.set("fileId", fileId); body.set("fields", JSON.stringify(fields));
      const response = await fetch("/api/ocr/workflow", { method: "POST", body, signal: abort.signal });
      const json = await response.json();
      if (!response.ok || !json.success) throw new Error(typeof json.error === "string" ? json.error : json.error?.message || "OCR scan failed.");
      if (!form.isConnected) return;
      let filled = 0;
      const applied: Record<string, string> = {};
      const segmentControl = controls.find(control => control.name === "flightSegments");
      const routeEdited = segmentControl && segmentControl.value !== initial.get(segmentControl);
      const routeNames = new Set(["flightSegments", "connections", "airline", "flightNumber", "departureAirport", "destination", "departureDate", "arrivalDate"]);
      for (const control of controls) {
        if (routeEdited && routeNames.has(control.name)) continue;
        const value = json.data?.values?.[control.name];
        if (typeof value !== "string" || control.value !== initial.get(control)) continue;
        // Do not replace an edit made while the scan was running.
        const prototype = control instanceof HTMLSelectElement ? HTMLSelectElement.prototype : control instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
        Object.getOwnPropertyDescriptor(prototype, "value")?.set?.call(control, value);
        control.dispatchEvent(new Event("input", { bubbles: true }));
        control.dispatchEvent(new Event("change", { bubbles: true }));
        applied[control.name] = value;
        filled++;
      }
      form.dispatchEvent(new CustomEvent("workflow-fields-filled", { detail: { source: "ocr", values: applied } }));
      setNotice(filled ? `${filled} field${filled === 1 ? "" : "s"} filled from document. Review the details, then click Save.` : "No matching fields found. Enter details manually or upload a clearer scan.");
    } catch (error) {
      if (form.isConnected) setNotice(abort.signal.aborted ? "Scan stopped or timed out. Retry OCR or enter details manually." : error instanceof Error ? error.message : "Scan failed. Please retry or enter details manually.");
    } finally {
      clearTimeout(timer); controller.current = null; setScanning(false); onBusy(false);
    }
  }
  return { scan, scanning, notice };
}
