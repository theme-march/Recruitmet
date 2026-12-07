import type { StageRecord } from "@/lib/workflow-history";

/** Hydrate the existing stage form when an attempt is selected; OCR uses the same native setters. */
export function hydrateStageRecordForm(root: HTMLElement, record: StageRecord | undefined, isNew: boolean) {
  const data = { ...(record?.data || {}), ...((record?.data.formData || {}) as Record<string, unknown>) };
  for (const element of Array.from(root.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>("input[name],select[name],textarea[name]"))) {
    if (element instanceof HTMLInputElement && ["file", "hidden", "submit", "button"].includes(element.type)) continue;
    let value = isNew ? undefined : data[element.name];
    if (element instanceof HTMLInputElement && element.type === "checkbox") { element.checked = value === true; continue; }
    if (element instanceof HTMLInputElement && element.type === "date" && typeof value === "string") value = value.slice(0, 10);
    if (element instanceof HTMLInputElement && element.type === "datetime-local" && typeof value === "string") value = value.slice(0, 16);
    const text = value == null ? "" : String(value);
    if (element instanceof HTMLSelectElement) {
      let desired = Array.from(element.options).find(o => o.value.toLowerCase().replace(/_/g, " ") === text.toLowerCase().replace(/_/g, " "))?.value;
      if (!desired) {
        if (!Array.from(element.options).some(o => o.value === "")) element.add(new Option("Select an option...", ""), 0);
        desired = "";
      }
      element.value = desired;
    } else {
      const proto = element instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
      Object.getOwnPropertyDescriptor(proto, "value")?.set?.call(element, text);
    }
  }
  root.querySelectorAll("form").forEach(form => form.dispatchEvent(new Event("workflow-fields-filled")));
}
