import { cn } from "@/lib/utils";

interface ProgressProps {
  /** What the bar is for; a screen reader hears this, so it is required. */
  label: string;
  /** Done so far, 0..max. Leave it out for work with no known end: the bar then pulses. */
  value?: number;
  max?: number;
  /** `inverse` is for a bar on the dark selection bar. */
  tone?: "default" | "inverse";
  size?: "sm" | "md";
  className?: string;
}

/**
 * A bar for work in progress, known (`value`) or not. Never a spinner's job: a spinner sits in a line of text.
 * The pulse of an unknown bar stops under prefers-reduced-motion.
 */
export function Progress({ label, value, max = 100, tone = "default", size = "md", className }: ProgressProps) {
  const indeterminate = value === undefined;
  const clamped = indeterminate ? 0 : Math.min(Math.max(value, 0), max);
  const percent = max > 0 ? (clamped / max) * 100 : 0;
  return (
    <div
      data-slot="progress"
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={indeterminate ? undefined : clamped}
      className={cn("w-full overflow-hidden rounded-full", size === "sm" ? "h-1" : "h-1.5", tone === "inverse" ? "bg-background/20" : "bg-muted", className)}
    >
      <div
        data-slot="progress-fill"
        className={cn("h-full rounded-full", tone === "inverse" ? "bg-background" : "bg-primary", indeterminate ? "w-1/2 animate-pulse motion-reduce:animate-none" : "transition-all duration-base ease-standard motion-reduce:transition-none")}
        style={indeterminate ? undefined : { width: `${percent}%` }}
      />
    </div>
  );
}
