// D67 Stop 5: what a flag's fix buttons ask of the Gantt page (FlagFixes.tsx),
// apart so the components' file exports components only.

import { createContext, useContext } from "react";
import type { SchedBatch } from "../../../lib/production";

export interface FlagFixHost {
  /** Open a batch's dialog at its Recipe picker or its Turns. */
  openBatch: (batchId: number, focus: "recipe" | "turns") => void;
  /** The batches on the schedule now (a batch's brew day for Move the batch). */
  batches: SchedBatch[];
}

export const FlagFixContext = createContext<FlagFixHost | null>(null);

/** The host, or null outside the Gantt (the buttons that need it aren't offered then). */
export function useFlagFixHost(): FlagFixHost | null {
  return useContext(FlagFixContext);
}

/**
 * D67 QA gap 12: where a flag row's refusal shows. A 409 refreshes the
 * schedule, and the flag it came from changes its key or goes, so a sentence
 * kept in the row was lost; the dialog around the rows (the batch dialog, the
 * Flags list) keeps it at its top instead.
 */
export const FlagErrorContext = createContext<((error: string | null) => void) | null>(null);

/** The dialog's error setter, or null when the rows show their own. */
export function useFlagErrorSink(): ((error: string | null) => void) | null {
  return useContext(FlagErrorContext);
}
