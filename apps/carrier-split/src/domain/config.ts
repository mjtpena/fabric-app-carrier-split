/**
 * Domain rules and thresholds for Carrier Split.
 * All business constants live here so the solver, UI, tests, and About page agree.
 */
export const CONFIG = {
  /** Maximum share of a ship day's parcels any single carrier may take unless others are exhausted. */
  MAX_SHARE: 0.6,
  /** Utilisation threshold (ratio of hardCap) that surfaces a carrier in Today alerts. */
  HIGH_UTILISATION_ALERT: 0.9,
  /** Marginal capacity increment used to value extra carrier capacity in the Weir tool. */
  MARGINAL_CAPACITY_STEP: 1000,
  /** Weight band upper bounds (kg) used across rate cards. */
  WEIGHT_BANDS_KG: [2, 5, 15] as readonly number[],
  /** Carrier holiday dates (MM-DD) skipped when counting business transit days, alongside Sundays. */
  CARRIER_HOLIDAYS_MMDD: ['01-01', '12-25', '12-26'] as readonly string[],
  /** Volume tier milestones (parcels/day) for next-tier progress calculation. */
  VOLUME_TIERS: [50, 100, 150, 200] as readonly number[],
} as const;
