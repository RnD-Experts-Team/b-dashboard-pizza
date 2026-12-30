import { useAuthStore } from "@/lib/auth/auth.store";
import { WRITE_ANNOUNCEMENTS_ROUTE } from "@/lib/announcements/reading-rules";

/**
 * Whether the signed-in user may write announcements, as pizzasys says (a super admin always).
 * Those people are `exempt` from the reading rules and never owe an answer to a required
 * question. The selector runs on every auth-store change, so the answer follows the auth
 * rules when they arrive, and the component only re-renders when the yes / no flips.
 */
export function useCanWriteAnnouncements(): boolean {
  return useAuthStore((s) => s.canAccessRoute(WRITE_ANNOUNCEMENTS_ROUTE));
}

/** The same answer outside React (the store reads it when it filters a list). */
export function canWriteAnnouncementsNow(): boolean {
  return useAuthStore.getState().canAccessRoute(WRITE_ANNOUNCEMENTS_ROUTE);
}
