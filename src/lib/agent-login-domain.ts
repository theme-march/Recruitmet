import "server-only";
import { loadGeneralSettings } from "@/lib/settings-server";

/** Domain for auto-generated agent portal logins, derived from the software name in General Settings. */
export async function agentLoginDomain() {
  const slug = (await loadGeneralSettings()).softwareName.toLowerCase().replace(/[^a-z0-9]+/g, "");
  return `agent.${slug || "irms"}.local`;
}
