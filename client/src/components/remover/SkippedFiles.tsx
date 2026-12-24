/** Lists files that were left out of a batch, grouped by reason. */
import { AlertTriangle } from "lucide-react";

export interface SkippedFile {
  name: string;
  reason: string;
}

const NAMES_SHOWN = 5;

export default function SkippedFiles({ title, files }: { title: string; files: SkippedFile[] }) {
  if (!files.length) return null;
  const reasons = Array.from(new Set(files.map((file) => file.reason)));
  return (
    <div role="alert" className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-100">
      <p className="flex items-center gap-2 font-semibold">
        <AlertTriangle aria-hidden className="h-4 w-4 shrink-0 text-amber-300" />
        {title}
      </p>
      <ul className="mt-1.5 space-y-1.5 text-xs leading-relaxed">
        {reasons.map((reason) => {
          const names = files.filter((file) => file.reason === reason).map((file) => file.name);
          const rest = names.length - NAMES_SHOWN;
          return (
            <li key={reason}>
              <span className="break-all font-mono-custom">
                {names.slice(0, NAMES_SHOWN).join(", ")}
                {rest > 0 ? ` and ${rest} more` : ""}
              </span>
              <span className="block text-amber-100/80">{reason}</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
