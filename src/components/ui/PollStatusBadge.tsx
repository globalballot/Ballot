import { AlertTriangle, Ban, CheckCircle2, Lock } from "lucide-react";
import type { PollStatus } from "@/types/poll";

type PollStatusBadgeProps = {
  status: PollStatus;
};

const STATUS_META: Record<
  PollStatus,
  {
    label: string;
    classes: string;
    icon: typeof Lock;
  }
> = {
  open: {
    label: "Open · Results Hidden",
    classes: "border-emerald-200 bg-emerald-50 text-emerald-800",
    icon: Lock,
  },
  closed: {
    label: "Closed · Results Published",
    classes: "border-slate-300 bg-slate-100 text-slate-800",
    icon: CheckCircle2,
  },
  under_review: {
    label: "Under Review",
    classes: "border-amber-300 bg-amber-50 text-amber-900",
    icon: AlertTriangle,
  },
  removed: {
    label: "Removed",
    classes: "border-red-200 bg-red-50 text-red-800",
    icon: Ban,
  },
};

export function PollStatusBadge({ status }: PollStatusBadgeProps) {
  const config = STATUS_META[status];
  const Icon = config.icon;

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium ${config.classes}`}
    >
      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>{config.label}</span>
    </span>
  );
}
