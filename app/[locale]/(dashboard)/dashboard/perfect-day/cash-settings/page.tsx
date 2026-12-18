import { AccessGate, PD_RULES } from "@/components/perfect-day-admin/access";
import { CashSettingsView } from "@/components/perfect-day-admin/cash-settings-view";

export default function PerfectDayCashSettingsPage() {
  return (
    <AccessGate rule={PD_RULES.cashSettings}>
      <CashSettingsView />
    </AccessGate>
  );
}
