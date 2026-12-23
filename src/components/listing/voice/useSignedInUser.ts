"use client";

import { useContext } from "react";
import { SessionContext } from "next-auth/react";

/**
 * Who is signed in, as the phone's notes are keyed to them (voice-input Q11). Empty where there is no session provider or no
 * one: then no note is kept or sent, and the microphone is not offered. Read from the context, not `useSession`, which throws
 * outside a provider.
 */
export function useSignedInUserId(): string {
  return useContext(SessionContext)?.data?.user?.id ?? "";
}
