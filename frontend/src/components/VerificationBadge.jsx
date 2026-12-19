import { ShieldCheck, UserCheck, Archive, Clock } from "lucide-react";

const STATUS_META = {
  clinician_verified: {
    label: "Clinician verified",
    colorClass: "text-teal-700",
    Icon: ShieldCheck,
  },
  patient_confirmed: {
    label: "Patient confirmed",
    colorClass: "text-sky-700",
    Icon: UserCheck,
  },
  legacy_verified: {
    label: "Legacy verified",
    colorClass: "text-slate-600",
    Icon: Archive,
  },
  pending_review: {
    label: "Pending review",
    colorClass: "text-amber-700",
    Icon: Clock,
  },
};

export function getVerificationLabel(status) {
  return STATUS_META[status]?.label ?? status ?? "Unknown";
}

export default function VerificationBadge({ status, className = "" }) {
  const { label, colorClass, Icon } =
    STATUS_META[status] || STATUS_META.legacy_verified;

  return (
    <span
      className={`inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap shrink-0 ${colorClass} ${className}`}
    >
      <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      <span>{label}</span>
    </span>
  );
}
