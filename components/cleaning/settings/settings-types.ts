import type { SettingsDraft } from "@/lib/cleaning/settings-draft";

/** What every section of the settings dialog receives from the shell. */
export interface SectionProps {
  draft: SettingsDraft;
  /** Change one field. */
  set: <K extends keyof SettingsDraft>(key: K, value: SettingsDraft[K]) => void;
  /** A readable message for a field — ours first, else the server's 422 text. */
  fieldError: (key: keyof SettingsDraft) => string | undefined;
  disabled: boolean;
}
