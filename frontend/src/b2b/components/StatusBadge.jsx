import { Badge } from "@/b2b/components/ui/badge";

const STATUS_STYLES = {
  draft:                    { bg: "bg-zinc-800", text: "text-zinc-300", label: "Draft" },
  submitted:                { bg: "bg-blue-500/15", text: "text-blue-400", label: "Submitted" },
  in_review:                { bg: "bg-amber-500/15", text: "text-amber-400", label: "In Review" },
  label_approved:           { bg: "bg-violet-500/15", text: "text-violet-300", label: "Label Approved" },
  pending_platform_review:  { bg: "bg-cyan-500/15", text: "text-cyan-300", label: "Platform Review" },
  rejected:                 { bg: "bg-red-500/15", text: "text-red-400", label: "Rejected" },
  delivering:               { bg: "bg-sky-500/15", text: "text-sky-400", label: "Delivering" },
  live:                     { bg: "bg-emerald-500/15", text: "text-emerald-400", label: "Live" },
  takedown:                 { bg: "bg-zinc-700", text: "text-zinc-300", label: "Takedown" },
};

export function StatusBadge({ status }) {
  const s = STATUS_STYLES[status] || STATUS_STYLES.draft;
  return (
    <span className={`inline-flex items-center px-2 py-0.5 text-[11px] font-medium tracking-wide ${s.bg} ${s.text}`}>
      <span className="w-1.5 h-1.5 rounded-full bg-current mr-1.5 opacity-70" />
      {s.label}
    </span>
  );
}
