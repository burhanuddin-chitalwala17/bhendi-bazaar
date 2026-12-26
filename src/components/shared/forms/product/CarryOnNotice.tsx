"use client";

import { Button } from "@/components/ui/button";
import { useShopPlan } from "@/components/subscriptions/plan-context";
import { CARRY_ON_COPY } from "./draft-copy";
import { CARRY_ON, useCarryOn } from "./useCarryOn";

/** "Carry on?" (ux.md S8): above the list and the add page, once per device, until the shop answers. */
export function CarryOnNotice() {
  const { state, photosLost, busy, failed, carryOn, discard } = useCarryOn();
  // A member who may not add products is not asked; the copy stays on the device and the server would refuse the tap anyway (S8 Refused).
  const { canAddProducts } = useShopPlan();
  if (!canAddProducts || state === CARRY_ON.NONE) return null;
  if (state === CARRY_ON.UNREADABLE) {
    return (
      <div role="status" className="flex flex-col gap-2 rounded-card border border-border bg-muted/40 p-3 text-sm sm:flex-row sm:items-center sm:justify-between">
        <span>{CARRY_ON_COPY.unreadable}</span>
        <Button type="button" size="sm" variant="outline" className="min-h-10" onClick={discard}>
          {CARRY_ON_COPY.close}
        </Button>
      </div>
    );
  }
  return (
    <div role="status" className="flex flex-col gap-2 rounded-card border border-border bg-muted/40 p-3 text-sm sm:flex-row sm:items-center sm:justify-between">
      <div className="space-y-1">
        <p>{CARRY_ON_COPY.notice}</p>
        {photosLost && <p className="text-muted-foreground">{CARRY_ON_COPY.photosLost}</p>}
        {failed && <p role="alert" className="text-destructive">{CARRY_ON_COPY.failed}</p>}
      </div>
      <div className="flex gap-2">
        <Button type="button" size="sm" className="min-h-10" pending={busy} onClick={() => void carryOn()}>
          {failed ? CARRY_ON_COPY.tryAgain : CARRY_ON_COPY.carryOn}
        </Button>
        {photosLost && (
          <Button type="button" size="sm" variant="outline" className="min-h-10" disabled={busy} onClick={() => void carryOn(true)}>
            {CARRY_ON_COPY.addPhotos}
          </Button>
        )}
        <Button type="button" size="sm" variant="outline" className="min-h-10" disabled={busy} onClick={discard}>
          {CARRY_ON_COPY.discard}
        </Button>
      </div>
    </div>
  );
}
