"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Check, Loader2 } from "lucide-react";
import { setConsent } from "@/app/app/actions";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

type Answer = boolean | null;

const QUESTIONS = [
  { key: "photo", label: "Are you happy to appear in photos?", hint: "Taken at the warehouse, on routes and at harvests, for our website, social media and newsletters." },
  { key: "video", label: "Are you happy to appear in videos?", hint: "Short clips for social media, and training videos we film ourselves." },
] as const;

/** The photo and video question, asked in the induction and changed from the
 *  profile. Two separate yes/no answers; either answer is fine. */
export function ConsentForm({ photo, video, idPrefix = "consent", inProfile = false }: { photo: Answer; video: Answer; idPrefix?: string; inProfile?: boolean }) {
  const [v, setV] = useState<{ photo: Answer; video: Answer }>({ photo, video });
  const [pending, run] = useTransition();
  const router = useRouter();
  const answered = v.photo !== null && v.video !== null;
  const changed = v.photo !== photo || v.video !== video;
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (v.photo === null || v.video === null) return;
        const input = { photo: v.photo, video: v.video };
        run(async () => {
          const r = await setConsent(input);
          if (r.ok) { toast.success(r.message); router.refresh(); } else toast.error(r.error);
        });
      }}
    >
      {QUESTIONS.map((q) => (
        <fieldset key={q.key} className="flex flex-col gap-2" aria-describedby={`${idPrefix}-${q.key}-hint`}>
          <legend className="font-semibold text-ink">{q.label}</legend>
          <p id={`${idPrefix}-${q.key}-hint`} className="-mt-1 text-sm text-muted-foreground">{q.hint}</p>
          <div className="flex gap-2">
            {([true, false] as const).map((value) => {
              const on = v[q.key] === value;
              return (
                <label
                  key={String(value)}
                  className={cn(
                    "flex h-11 min-w-24 cursor-pointer items-center justify-center gap-1.5 rounded-xl border px-4 font-semibold transition-colors has-focus-visible:ring-3 has-focus-visible:ring-ring/50",
                    on ? "border-teal bg-teal text-white" : "border-border bg-card text-ink hover:border-teal/60",
                  )}
                >
                  <input type="radio" className="sr-only" name={`${idPrefix}-${q.key}`} value={value ? "yes" : "no"} checked={on} onChange={() => setV({ ...v, [q.key]: value })} />
                  {on && <Check className="size-4" aria-hidden />}
                  {value ? "Yes" : "No"}
                </label>
              );
            })}
          </div>
        </fieldset>
      ))}
      <p className="text-sm text-muted-foreground">{inProfile ? "Either answer is fine, and you can change your mind at any time." : "You can change your mind at any time from My profile."}</p>
      <Button type="submit" className="h-11 self-start px-5 text-base" disabled={pending || !answered || !changed}>
        {pending ? <Loader2 className="size-5 animate-spin" aria-hidden /> : <Check className="size-5" aria-hidden />} Save my answers
      </Button>
    </form>
  );
}
