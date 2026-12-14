import { experienceLabels, type ExperienceLevel } from "../lib/experience";

export function ExperienceBadge({ level }: { level?: ExperienceLevel | null }) {
  if (!level) return null;

  return (
    <span className="inline-flex rounded-full border border-border bg-background px-2.5 py-1 text-xs text-muted-foreground">
      {experienceLabels[level]}
    </span>
  );
}
