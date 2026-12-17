import { ShieldAlert } from "lucide-react";

export default function SafetyDisclaimer() {
  return (
    <div className="bg-amber-50/80 border border-amber-200/80 text-amber-900 text-xs px-4 py-2.5 rounded-2xl flex items-center gap-2.5">
      <ShieldAlert className="w-4 h-4 shrink-0 text-amber-600" />
      <span className="leading-relaxed">
        <strong className="font-semibold">Clinical Safety Notice:</strong> CareRecall is a
        longitudinal medical memory and information assistant—not an autonomous doctor. It does not
        diagnose, prescribe, or modify dosages. Every AI summary links back to dated source records.
      </span>
    </div>
  );
}