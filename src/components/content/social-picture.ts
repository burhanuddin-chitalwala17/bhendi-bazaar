import type { SocialPicturePresetsDto, StyledAspect } from "@server/content/enhancement.types";
import { LETTERING_ROLE, type LetteringChipDto, type LetteringChoice } from "@server/content/lettering.types";

/** Where the window opened from the composer starts (ux journey 1): the post's shape and its products' photos. */
export function socialStart(presets: SocialPicturePresetsDto): { aspect: StyledAspect | null; refs: string[] } {
  return { aspect: presets.aspect, refs: [...presets.referenceRefs] };
}

/** A post picture has no photo of its own: the first picture to follow stands in for it (Q56). */
export function socialSource(refs: readonly string[]): { sourceRef: string; referenceRefs: string[] } | null {
  const [sourceRef, ...referenceRefs] = refs;
  return sourceRef ? { sourceRef, referenceRefs } : null;
}

/** Add words as picks by role: the server writes the price, offer and name from the live product (Q55, Invariant 1). */
export function letteringPicks(chips: readonly LetteringChipDto[], picked: ReadonlySet<number>, own: string): LetteringChoice[] {
  const picks: LetteringChoice[] = chips.flatMap((chip, index): LetteringChoice[] => {
    if (!picked.has(index)) return [];
    if (chip.role === LETTERING_ROLE.SHOP) return [{ role: LETTERING_ROLE.SHOP }];
    if ((chip.role === LETTERING_ROLE.PRICE || chip.role === LETTERING_ROLE.OFFER) && chip.productId) return [{ role: chip.role, productId: chip.productId }];
    return [];
  });
  const text = own.trim();
  return text ? [...picks, { role: LETTERING_ROLE.OWN, text }] : picks;
}
