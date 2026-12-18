import { AccessGate, PD_RULES } from "@/components/perfect-day-admin/access";
import { TemplateList } from "@/components/perfect-day-admin/template-list";

export default function PerfectDayTemplatesPage() {
  return (
    <AccessGate rule={PD_RULES.templates}>
      <TemplateList />
    </AccessGate>
  );
}
