import { AccessGate, PD_RULES } from "@/components/perfect-day-admin/access";
import { BusyDaysView } from "@/components/perfect-day-admin/busy-days-view";

export default function PerfectDayBusyDaysPage() {
  return (
    <AccessGate rule={PD_RULES.busyDays}>
      <BusyDaysView />
    </AccessGate>
  );
}
