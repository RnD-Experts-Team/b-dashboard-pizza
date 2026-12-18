import { AccessGate, PD_RULES } from "@/components/perfect-day-admin/access";
import { TemplateEditor } from "@/components/perfect-day-admin/template-editor";

export default function NewPerfectDayTemplatePage() {
  return (
    <AccessGate rule={PD_RULES.createTemplate}>
      <TemplateEditor templateId={null} />
    </AccessGate>
  );
}
