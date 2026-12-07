import { Plus } from "lucide-react";
import { FIRST_AID_LABEL } from "@/lib/domain";
import { cn } from "@/lib/utils";

/** The "+" beside a first aider's name: a white cross on green, like the
 *  first aid sign. Screen readers hear "First aider". */
export function FirstAidMark({ className }: { className?: string }) {
  return (
    <span title={FIRST_AID_LABEL} className={cn("inline-flex size-4 shrink-0 items-center justify-center rounded-full bg-green text-white", className)}>
      <Plus className="size-3" strokeWidth={3.5} aria-hidden />
      <span className="sr-only">{FIRST_AID_LABEL}</span>
    </span>
  );
}
