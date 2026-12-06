import { formatInstantTime } from "@/lib/dates";

/** When someone was signed in to and out of a harvest, if it was recorded. */
export function SignTimes({ signedInAt, signedOutAt }: { signedInAt: Date | null; signedOutAt: Date | null }) {
  if (!signedInAt) return null;
  return (
    <span className="text-sm text-ink-soft tabular">
      In {formatInstantTime(signedInAt)}
      {signedOutAt && `, out ${formatInstantTime(signedOutAt)}`}
    </span>
  );
}
