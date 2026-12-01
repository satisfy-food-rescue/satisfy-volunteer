"use client";

import { acceptSiteInduction } from "@/app/app/actions";
import { ActionButton } from "./action-button";

export function AcceptSiteInductionButton({ shiftId }: { shiftId: string }) {
  return (
    <ActionButton className="h-12 w-full text-base @3xl/app:w-auto @3xl/app:self-start" action={() => acceptSiteInduction(shiftId)}>
      I have read it and accept it
    </ActionButton>
  );
}
