/** The device's count of active seconds, as a batch command takes it and gives it back when the command did not land (D11). */
export interface ActiveClock {
  /** Hands over what has been counted, at most one command's worth (the server refuses more than 900). */
  take: () => number;
  give: (seconds: number) => void;
}

export const ACTIVE_CAP = 900;

/** Adapts `useActiveSeconds` so a command never sends more than the server accepts. */
export const clockOf = (source: { take: (cap?: number) => number; give: (count: number) => void }): ActiveClock => ({
  take: () => source.take(ACTIVE_CAP),
  give: source.give,
});
