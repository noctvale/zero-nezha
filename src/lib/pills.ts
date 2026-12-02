/**
 * Shared pill classes for the detail card (tabs, ranges, toggles, probe
 * tags) — the group-tab pill from ServerTable, flattened to h-5 on
 * 2026-12-02 (用户:「改扁点」). One definition so the two detail
 * components can't drift apart again.
 */
export const PILL_FLAT =
  "shrink-0 rounded-full px-2 py-0 text-[10px] leading-4 transition-colors cursor-pointer h-5 inline-flex items-center"
export const PILL_ON =
  "gtab-sel bg-primary text-primary-foreground font-medium shadow-[0_2px_8px_rgba(0,0,0,0.45),inset_0_1px_0_rgba(255,255,255,0.25)]"
export const PILL_OFF =
  "bg-black/30 text-muted-foreground hover:text-foreground dark:bg-white/10 dark:hover:bg-white/15"
/* Probe tags only: lighter tinted on-state (用户:「颜色改浅」),
   see .probe-tag-soft in index.css. */
export const PILL_ON_SOFT = "probe-tag-soft font-medium"
