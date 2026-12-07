// Single source of truth for HoldReturn vocabulary.
// Writers MUST use the canonical values; readers MUST match the legacy variants
// too because older rows were written as "HOLD"/"RETURN"/"ACTIVE" etc.

export const HOLD_TYPE = "Hold";
export const RETURN_TYPE = "Return";

export const HOLD_STATUS_ACTIVE = "On Hold";
export const HOLD_STATUS_RELEASED = "Released";
export const RETURN_STATUS_AWAITING = "Awaiting Decision";
export const RETURN_STATUS_RETURNED = "Returned";

export const HOLD_TYPE_VARIANTS = ["Hold", "HOLD", "hold"];
export const RETURN_TYPE_VARIANTS = ["Return", "RETURN", "return"];
// Statuses that mean "hold is still open" (canonical + legacy).
export const ACTIVE_HOLD_STATUS_VARIANTS = ["On Hold", "ON HOLD", "on hold", "ACTIVE", "Active", "active", "HOLD", "Hold"];

const norm = (value: string | null | undefined) => (value ?? "").trim().toLowerCase();
export const isHoldType = (value: string | null | undefined) => norm(value) === "hold";
export const isReturnType = (value: string | null | undefined) => norm(value) === "return";
export const isActiveHoldStatus = (value: string | null | undefined) => ACTIVE_HOLD_STATUS_VARIANTS.some((v) => v.toLowerCase() === norm(value));

/** Prisma where-fragment for HoldReturn rows that are currently active holds. */
export const activeHoldWhere = {
  type: { in: HOLD_TYPE_VARIANTS },
  status: { in: ACTIVE_HOLD_STATUS_VARIANTS },
};
