/** Continue numeric agent codes after the highest existing code, including gaps. */
export function nextAgentCode(agents: readonly { code: string }[]): string {
  let highest = 100;
  for (const { code } of agents) {
    const match = /^AGT-(\d+)$/i.exec(code);
    if (match) {
      const number = Number(match[1]);
      if (Number.isSafeInteger(number)) highest = Math.max(highest, number);
    }
  }
  if (!Number.isSafeInteger(highest + 1)) throw new Error("Agent code sequence is exhausted.");
  return `AGT-${String(highest + 1).padStart(3, "0")}`;
}
