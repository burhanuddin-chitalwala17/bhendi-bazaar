"use client";

import { useState } from "react";
import { StyledShotDialog } from "@/components/content/styled-shot-dialog";
import { ImproveDialog, type ImproveTarget } from "@/components/product/improve-dialog";
import { FEATURE } from "@/components/subscriptions/features";
import { LockedSheet } from "@/components/subscriptions/locked-sheet";
import { useShopPlan } from "@/components/subscriptions/plan-context";
import type { AvailableTool, EnhancementDto } from "@server/content/enhancement.types";

/**
 * Improve and Improve with AI on a gallery photograph: which sheet is open, the plan lock in front
 * of both (feature-access Q29), and what an accepted result does to its tile. The manager owns the
 * gallery, so the swap is its `replace`; everything else about enhancement lives here (ADR-0048).
 */
export function useGalleryImprove(replace: (sourceRef: string, resultRef: string) => void) {
  const plan = useShopPlan();
  const [planSheet, setPlanSheet] = useState(false);
  /** The photo the improve sheet is open on (image-enhancement spec R2); null when it is closed. */
  const [improving, setImproving] = useState<ImproveTarget | null>(null);
  /** The tool the sheet starts on, when a capture warning already named it (spec R6); else null. */
  const [preselect, setPreselect] = useState<AvailableTool | null>(null);
  /** Improve with AI (ai-images Q24, Q33): the same lock as the six tools. */
  const [styling, setStyling] = useState<ImproveTarget | null>(null);

  const closeImprove = () => {
    setImproving(null);
    setPreselect(null);
  };

  /**
   * An accepted improvement takes its tile over — same slot, same cover, same description — so the
   * slot shows the improved photo and the library holds both, the new pointing at the old (spec A1).
   * The old ref's capture verdict does not follow: the new photo is judged as itself, if at all.
   */
  const accepted = (sourceRef: string, result: EnhancementDto) => {
    closeImprove();
    if (result.resultRef) replace(sourceRef, result.resultRef);
  };

  return {
    /** Open the sheet on a photo, on the tool a capture warning named where it named one (spec R6). */
    openImprove: (target: ImproveTarget, tool?: AvailableTool) => {
      if (!plan.features.imageEnhancement) return setPlanSheet(true);
      setImproving(target);
      setPreselect(tool ?? null);
    },
    openStyled: (target: ImproveTarget) => {
      if (!plan.features.imageEnhancement) return setPlanSheet(true);
      setStyling(target);
    },
    dialogs: ({ orgId, orgCode }: { orgId?: string; orgCode?: string }) => (
      <>
        {orgId && <ImproveDialog orgId={orgId} target={improving} preselect={preselect} onAccepted={accepted} onClose={closeImprove} />}
        {orgId && (
          <StyledShotDialog
            orgId={orgId}
            orgCode={orgCode}
            target={styling}
            inForm
            onUse={(sourceRef, result) => {
              setStyling(null);
              accepted(sourceRef, result);
            }}
            onClose={() => setStyling(null)}
          />
        )}
        <LockedSheet feature={FEATURE.IMAGE_ENHANCEMENT} shop={plan.shop} open={planSheet} onOpenChange={setPlanSheet} />
      </>
    ),
  };
}
