import { FIRST_AID_LABEL } from "@/lib/domain";
import { cn } from "@/lib/utils";

/** The mark beside a first aider's name, drawn like the first aid sign: a
 *  thick white cross on a green square, so it never reads as a tick box or
 *  a button. Screen readers hear "First aider", unless `decorative`, beside
 *  words that already say it. */
export function FirstAidMark({ className, decorative = false }: { className?: string; decorative?: boolean }) {
  return (
    <span title={decorative ? undefined : FIRST_AID_LABEL} className={cn("inline-flex size-4 shrink-0", className)}>
      <svg viewBox="0 0 24 24" className="size-full" aria-hidden focusable="false">
        <rect width="24" height="24" rx="4" className="fill-green" />
        <path d="M9.2 4h5.6v5.2H20v5.6h-5.2V20H9.2v-5.2H4V9.2h5.2z" fill="#fff" />
      </svg>
      {!decorative && <span className="sr-only">{FIRST_AID_LABEL}</span>}
    </span>
  );
}
