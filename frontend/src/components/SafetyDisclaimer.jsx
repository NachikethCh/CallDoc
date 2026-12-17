import { ShieldAlert } from "lucide-react";

export default function SafetyDisclaimer() {
  return (
    <div className="bg-amber-50 border border-amber-200 text-amber-900 text-xs px-4 py-2 rounded-lg flex items-center gap-2">
      <ShieldAlert className="w-4 h-4 shrink-0 text-amber-600" />
      <span>
        <strong>Safety Notice:</strong> CareRecall is a medical memory and information assistant, not an
        autonomous doctor. It does not diagnose, prescribe, or modify dosages. All AI outputs link back
        to dated source records.
      </span>
    </div>
  );
}