import { AccessGate, PD_RULES } from "@/components/perfect-day-admin/access";
import { SupplierSchedulesView } from "@/components/perfect-day-admin/supplier-schedules-view";

export default function PerfectDaySupplierSchedulesPage() {
  return (
    <AccessGate rule={PD_RULES.supplierSchedules}>
      <SupplierSchedulesView />
    </AccessGate>
  );
}
