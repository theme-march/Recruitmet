export type CollectorInfo = {
  name: string;
  role: string;
  email: string;
  office: string;
};

/** Uses the staff details sent by the API; otherwise shows only the recorded name. */
export function getCollectorDetails(info?: CollectorInfo | null, rawCollector?: string | null): CollectorInfo {
  return info ?? { name: rawCollector?.trim() || "Not recorded", role: "", email: "", office: "" };
}
