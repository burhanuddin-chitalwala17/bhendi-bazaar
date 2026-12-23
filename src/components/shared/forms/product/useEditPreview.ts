"use client";

import { useState } from "react";
import { useSellPlaces } from "@/components/channel/useSellPlaces";
import { useTickedChannels } from "@/components/channel/useTickedChannels";
import type { ProductFormInput } from "@/components/product/console/types";
import { sellPlacesValuesOf } from "./sell-places-values";

/**
 * Preview on a product already on sale (sale-preview D9, Q12): nothing is saved by opening it. The places are read from the
 * values on screen, and the sheet says when they differ from what buyers see. Put on sale is not this screen's act.
 */
export function useEditPreview(args: { orgId: string; productId: string; team: boolean; values: () => ProductFormInput; dirty: boolean }) {
  const [open, setOpen] = useState(false);
  const values = open ? sellPlacesValuesOf(args.values()) : null;
  const state = useSellPlaces({ orgId: args.orgId, productId: args.productId, team: args.team, enabled: open, version: open, values });
  const ticks = useTickedChannels(state.places);
  return { open, show: () => setOpen(true), close: () => setOpen(false), state, ticks, unsaved: args.dirty };
}
