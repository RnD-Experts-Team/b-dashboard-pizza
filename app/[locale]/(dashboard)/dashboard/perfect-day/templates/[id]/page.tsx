import { notFound } from "next/navigation";
import { AccessGate, PD_RULES } from "@/components/perfect-day-admin/access";
import { TemplateEditor } from "@/components/perfect-day-admin/template-editor";

// A template id is a whole number: "42" opens, "new-x" or "4/2" is a 404.
// Tester: https://regex101.com/?flavor=javascript&regex=%5E%5Cd%2B%24&testString=42
const TEMPLATE_ID_RE = /^\d+$/;

export default async function EditPerfectDayTemplatePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!TEMPLATE_ID_RE.test(id)) notFound();
  return (
    <AccessGate rule={PD_RULES.template}>
      <TemplateEditor templateId={Number(id)} />
    </AccessGate>
  );
}
