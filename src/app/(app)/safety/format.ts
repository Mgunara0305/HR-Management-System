/**
 * Presentation helpers for health and safety.
 *
 * Two things are deliberate here.
 *
 * The hierarchy of control is ordered and styled so that "administrative" and
 * "ppe" read as weaker than "elimination", "substitution" and "engineering".
 * That ordering is the whole point of the field: a corrective action that
 * amounts to telling people to be careful has not fixed anything, and the page
 * should say so without an argument.
 *
 * Nothing here computes a safety statistic. Every figure on the hub comes from
 * `hse_statistics`, which knows the exposure hours and carries its own
 * caveats.
 */

import type { StatusTone } from "@/components/ui/status-badge";
import { formatDate, formatDateTime, humanise } from "@/domains/employees/format";

export { formatDate, formatDateTime, humanise };

/**
 * A label and the tone it reads in, as declared by a style map below.
 */
export interface ToneStyle {
  label: string;
  tone: StatusTone;
}

/**
 * A resolved style, ready to spread into `<StatusBadge {...style} />`.
 *
 * These maps used to carry a shadcn `variant` plus a literal Tailwind class
 * such as `bg-emerald-600 text-white dark:bg-emerald-700`. Those are fixed
 * palette values: they ignore the theme, and unlike the reserved `--status-*`
 * pairs they were never checked for contrast or colour vision deficiency.
 *
 * The raw `status` rides along so the badge can pick a more specific icon for
 * values like `draft` or `cancelled`, and so a call site cannot pair one
 * status with another's label.
 */
export interface BadgeStyle extends ToneStyle {
  status: string;
}

export function capitalise(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

export function titleise(value: string | null | undefined): string {
  if (!value) return "—";
  return capitalise(humanise(value));
}

/** "1 action" / "2 actions" */
export function plural(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? "" : "s"}`;
}

/** Whole days from today to a date-only string; negative once it has passed. */
export function daysUntil(date: string | null | undefined): number | null {
  if (!date) return null;
  const target = new Date(`${date}T00:00:00Z`).getTime();
  if (Number.isNaN(target)) return null;
  const today = new Date();
  const todayUtc = Date.UTC(
    today.getUTCFullYear(),
    today.getUTCMonth(),
    today.getUTCDate(),
  );
  return Math.round((target - todayUtc) / 86_400_000);
}

export function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

/** Statistic values arrive as numeric from PostgREST and may be null. */
export function formatStatistic(value: number | string | null | undefined): string {
  if (value === null || value === undefined || value === "") return "—";
  const amount = Number(value);
  if (!Number.isFinite(amount)) return "—";
  return new Intl.NumberFormat("en-GB", { maximumFractionDigits: 2 }).format(amount);
}

// ---------------------------------------------------------------------------
// Hierarchy of control
// ---------------------------------------------------------------------------

export interface ControlLevel {
  value: string;
  label: string;
  /** 1 is the strongest control, 5 the weakest. */
  rank: number;
  /** What choosing this level actually means for the risk. */
  meaning: string;
  strength: "strong" | "moderate" | "weak";
}

/**
 * Ordered strongest first. The list is presented in this order everywhere a
 * control level is chosen, so the strong options are the ones read first.
 */
export const CONTROL_LEVELS: readonly ControlLevel[] = [
  {
    value: "elimination",
    label: "Elimination",
    rank: 1,
    meaning: "The hazard is removed. Nobody has to do anything for it to stay removed.",
    strength: "strong",
  },
  {
    value: "substitution",
    label: "Substitution",
    rank: 2,
    meaning: "Something less hazardous does the same job.",
    strength: "strong",
  },
  {
    value: "engineering",
    label: "Engineering control",
    rank: 3,
    meaning: "A guard, barrier, interlock or extraction keeps people away from the hazard.",
    strength: "strong",
  },
  {
    value: "administrative",
    label: "Administrative control",
    rank: 4,
    meaning:
      "A procedure, briefing, sign or rota. It only works while people follow it, so it is a weak control.",
    strength: "moderate",
  },
  {
    value: "ppe",
    label: "Personal protective equipment",
    rank: 5,
    meaning:
      "The last line of defence. The hazard is untouched and the protection fails quietly, so this is the weakest control.",
    strength: "weak",
  },
] as const;

const CONTROL_BY_VALUE = new Map(CONTROL_LEVELS.map((level) => [level.value, level]));

export function controlLevel(value: string | null | undefined): ControlLevel | null {
  if (!value) return null;
  return CONTROL_BY_VALUE.get(value) ?? null;
}

/** Sort key that puts the strongest control first; unset levels sort last. */
export function controlRank(value: string | null | undefined): number {
  return controlLevel(value)?.rank ?? 99;
}

/**
 * The hierarchy of control, coloured in the order the hierarchy actually runs.
 *
 * The old styling was not monotonic: a moderate control got solid amber and a
 * weak one got a *lighter* dashed amber, so relying on personal protective
 * equipment looked less concerning than an engineering control. That is
 * backwards. Eliminating a hazard is the strong end and PPE is the last resort
 * — a hazard left to a weak control is the thing an inspector writes up, so it
 * reads as the most serious of the three.
 */
export function controlLevelStyle(value: string | null | undefined): BadgeStyle {
  const level = controlLevel(value);
  if (!level) {
    return {
      status: "unknown",
      label: "No control level set",
      tone: "neutral",
    };
  }
  return {
    status: level.strength,
    label: `${level.rank}. ${level.label}`,
    tone:
      level.strength === "strong"
        ? "good"
        : level.strength === "moderate"
          ? "warn"
          : "critical",
  };
}

// ---------------------------------------------------------------------------
// Incidents
// ---------------------------------------------------------------------------

export const INCIDENT_TYPE_OPTIONS = [
  { value: "near_miss", label: "Near miss — nobody was hurt this time" },
  { value: "injury", label: "Injury" },
  { value: "illness", label: "Work-related illness" },
  { value: "property_damage", label: "Damage to property or equipment" },
  { value: "environmental", label: "Spill, release or other environmental event" },
  { value: "dangerous_occurrence", label: "Dangerous occurrence" },
  { value: "security", label: "Security incident" },
  { value: "other", label: "Something else" },
] as const;

export const SEVERITY_OPTIONS = [
  { value: "near_miss", label: "Near miss — no harm done" },
  { value: "minor", label: "Minor — first aid or less" },
  { value: "moderate", label: "Moderate — treatment needed" },
  { value: "serious", label: "Serious — hospital or time off" },
  { value: "major", label: "Major" },
  { value: "fatal", label: "Fatal" },
] as const;

const INCIDENT_TYPE_LABELS: Record<string, string> = {
  near_miss: "Near miss",
  injury: "Injury",
  illness: "Illness",
  property_damage: "Property damage",
  environmental: "Environmental",
  dangerous_occurrence: "Dangerous occurrence",
  security: "Security",
  other: "Other",
};

export function incidentTypeLabel(value: string): string {
  return INCIDENT_TYPE_LABELS[value] ?? titleise(value);
}

const SEVERITY_STYLES: Record<string, ToneStyle> = {
  near_miss: { label: "Near miss", tone: "info" },
  minor: { label: "Minor", tone: "neutral" },
  moderate: { label: "Moderate", tone: "warn" },
  serious: { label: "Serious", tone: "warn" },
  major: { label: "Major", tone: "critical" },
  fatal: { label: "Fatal", tone: "critical" },
};

export function severityStyle(value: string): BadgeStyle {
  return { status: value, ...(SEVERITY_STYLES[value] ?? { label: titleise(value), tone: "neutral" }) };
}

const INCIDENT_STATUS_STYLES: Record<string, ToneStyle> = {
  reported: { label: "Reported", tone: "warn" },
  under_investigation: { label: "Under investigation", tone: "warn" },
  actions_open: { label: "Actions open", tone: "warn" },
  closed: { label: "Closed", tone: "good" },
  reopened: { label: "Reopened", tone: "critical" },
};

export function incidentStatusStyle(value: string): BadgeStyle {
  return { status: value, ...(INCIDENT_STATUS_STYLES[value] ?? { label: titleise(value), tone: "neutral" }) };
}

/** Statuses that mean the incident is still live work. */
export const OPEN_INCIDENT_STATUSES = [
  "reported",
  "under_investigation",
  "actions_open",
  "reopened",
] as const;

export const INVOLVEMENT_OPTIONS = [
  { value: "injured", label: "Injured" },
  { value: "involved", label: "Involved" },
  { value: "witness", label: "Witness" },
  { value: "first_aider", label: "First aider" },
  { value: "reporter", label: "Reporter" },
  { value: "other", label: "Other" },
] as const;

// ---------------------------------------------------------------------------
// Injuries — medical detail, shown only where the viewer may read it
// ---------------------------------------------------------------------------

export const INJURY_TYPE_OPTIONS = [
  { value: "cut", label: "Cut or laceration" },
  { value: "bruise", label: "Bruise" },
  { value: "burn", label: "Burn" },
  { value: "fracture", label: "Fracture" },
  { value: "sprain", label: "Sprain or strain" },
  { value: "crush", label: "Crush" },
  { value: "eye", label: "Eye injury" },
  { value: "inhalation", label: "Inhalation" },
  { value: "poisoning", label: "Poisoning" },
  { value: "electric_shock", label: "Electric shock" },
  { value: "psychological", label: "Psychological" },
  { value: "other", label: "Other" },
] as const;

export const TREATMENT_OPTIONS = [
  { value: "none", label: "None" },
  { value: "first_aid", label: "First aid on site" },
  { value: "clinic", label: "Clinic" },
  { value: "hospital", label: "Hospital, not admitted" },
  { value: "admitted", label: "Admitted to hospital" },
  { value: "fatality", label: "Fatality" },
] as const;

export function treatmentLabel(value: string): string {
  return TREATMENT_OPTIONS.find((option) => option.value === value)?.label ?? titleise(value);
}

export function injuryTypeLabel(value: string): string {
  return INJURY_TYPE_OPTIONS.find((option) => option.value === value)?.label ?? titleise(value);
}

// ---------------------------------------------------------------------------
// Corrective actions
// ---------------------------------------------------------------------------

export const ACTION_TYPE_OPTIONS = [
  { value: "immediate", label: "Immediate" },
  { value: "corrective", label: "Corrective" },
  { value: "preventive", label: "Preventive" },
  { value: "improvement", label: "Improvement" },
] as const;

export const PRIORITY_OPTIONS = [
  { value: "low", label: "Low" },
  { value: "medium", label: "Medium" },
  { value: "high", label: "High" },
  { value: "critical", label: "Critical" },
] as const;

const ACTION_STATUS_STYLES: Record<string, ToneStyle> = {
  open: { label: "Open", tone: "warn" },
  in_progress: { label: "In progress", tone: "warn" },
  completed: { label: "Completed", tone: "good" },
  overdue: { label: "Overdue", tone: "critical" },
  cancelled: { label: "Cancelled", tone: "neutral" },
};

export function actionStatusStyle(value: string): BadgeStyle {
  return { status: value, ...(ACTION_STATUS_STYLES[value] ?? { label: titleise(value), tone: "neutral" }) };
}

const PRIORITY_STYLES: Record<string, ToneStyle> = {
  low: { label: "Low", tone: "neutral" },
  medium: { label: "Medium", tone: "info" },
  high: { label: "High", tone: "warn" },
  critical: { label: "Critical", tone: "critical" },
};

export function priorityStyle(value: string): BadgeStyle {
  return { status: value, ...(PRIORITY_STYLES[value] ?? { label: titleise(value), tone: "neutral" }) };
}

/** The statuses the closure guard counts as outstanding. */
export const OUTSTANDING_ACTION_STATUSES = ["open", "in_progress", "overdue"] as const;

export function isOutstanding(status: string): boolean {
  return (OUTSTANDING_ACTION_STATUSES as readonly string[]).includes(status);
}

// ---------------------------------------------------------------------------
// Inspections
// ---------------------------------------------------------------------------

export const INSPECTION_TYPE_OPTIONS = [
  { value: "workplace", label: "Workplace" },
  { value: "equipment", label: "Equipment" },
  { value: "fire", label: "Fire" },
  { value: "electrical", label: "Electrical" },
  { value: "housekeeping", label: "Housekeeping" },
  { value: "audit", label: "Audit" },
  { value: "external", label: "External" },
  { value: "drill", label: "Drill" },
  { value: "other", label: "Other" },
] as const;

const INSPECTION_STATUS_STYLES: Record<string, ToneStyle> = {
  scheduled: { label: "Scheduled", tone: "info" },
  completed: { label: "Completed", tone: "good" },
  overdue: { label: "Overdue", tone: "critical" },
  cancelled: { label: "Cancelled", tone: "neutral" },
};

export function inspectionStatusStyle(value: string): BadgeStyle {
  return { status: value, ...(INSPECTION_STATUS_STYLES[value] ?? { label: titleise(value), tone: "neutral" }) };
}

export const RISK_RATING_OPTIONS = [
  { value: "low", label: "Low" },
  { value: "medium", label: "Medium" },
  { value: "high", label: "High" },
  { value: "critical", label: "Critical" },
] as const;

const RISK_RATING_STYLES: Record<string, ToneStyle> = {
  low: { label: "Low", tone: "neutral" },
  medium: { label: "Medium", tone: "info" },
  high: { label: "High", tone: "warn" },
  critical: { label: "Critical", tone: "critical" },
};

export function riskRatingStyle(value: string): BadgeStyle {
  return { status: value, ...(RISK_RATING_STYLES[value] ?? { label: titleise(value), tone: "neutral" }) };
}

export function riskRatingRank(value: string): number {
  const order = ["critical", "high", "medium", "low"];
  const index = order.indexOf(value);
  return index === -1 ? order.length : index;
}

// ---------------------------------------------------------------------------
// PPE
// ---------------------------------------------------------------------------

const PPE_STATUS_STYLES: Record<string, ToneStyle> = {
  issued: { label: "Issued", tone: "good" },
  replaced: { label: "Replaced", tone: "info" },
  returned: { label: "Returned", tone: "neutral" },
  lost: { label: "Lost", tone: "warn" },
  damaged: { label: "Damaged", tone: "warn" },
};

export function ppeStatusStyle(value: string): BadgeStyle {
  return { status: value, ...(PPE_STATUS_STYLES[value] ?? { label: titleise(value), tone: "neutral" }) };
}

export const PPE_RETURN_REASONS = [
  { value: "returned", label: "Returned in usable condition" },
  { value: "replaced", label: "Replaced with a new item" },
  { value: "damaged", label: "Damaged" },
  { value: "lost", label: "Lost" },
] as const;

/** The window the hub and the employee view treat as "due for replacement". */
export const PPE_REPLACEMENT_HORIZON_DAYS = 30;

/** The window the hub treats as "coming up" for inspections. */
export const INSPECTION_HORIZON_DAYS = 60;

/** The reporting period the statistics panel asks the database for. */
export const STATISTICS_WINDOW_DAYS = 365;

// ---------------------------------------------------------------------------
// Return to work
// ---------------------------------------------------------------------------

export const RETURN_TO_WORK_STATUS_OPTIONS = [
  { value: "planned", label: "Planned" },
  { value: "phased", label: "Phased return" },
  { value: "full_duties", label: "Back on full duties" },
  { value: "ongoing_adjustments", label: "Ongoing adjustments" },
  { value: "closed", label: "Closed" },
] as const;

const RETURN_TO_WORK_STATUS_STYLES: Record<string, ToneStyle> = {
  planned: { label: "Planned", tone: "info" },
  phased: { label: "Phased return", tone: "info" },
  full_duties: { label: "Full duties", tone: "good" },
  ongoing_adjustments: { label: "Ongoing adjustments", tone: "info" },
  closed: { label: "Closed", tone: "neutral" },
};

export function returnToWorkStatusStyle(value: string): BadgeStyle {
  return (
    { status: value, ...(RETURN_TO_WORK_STATUS_STYLES[value] ?? { label: titleise(value), tone: "neutral" }) }
  );
}
