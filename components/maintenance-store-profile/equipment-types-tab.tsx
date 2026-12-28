"use client";

import { useMemo, useState } from "react";
import { Loader2, Pencil, Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { MultiSelect } from "@/components/shared/multi-select";
import { EntityCombobox } from "@/components/maintenance-payments/entity-combobox";
import { describedBy, FormField } from "@/components/maintenance-technicians/form-field";
import { useCatalogIssues } from "@/components/maintenance-technicians/use-catalog-issues";
import { useAuth } from "@/lib/auth/use-auth";
import { getTicketsFieldErrors } from "@/lib/api/maintenance-tickets-errors";
import { MaintenanceTicketsError } from "@/lib/api/maintenance-error";
import { maintenanceStoreProfileService, useEquipmentTypes } from "@/lib/hooks/use-maintenance-store-profile";
import { nameKey, tidyName } from "@/lib/maintenance/names";
import type { EquipmentType, EquipmentTypeFieldInput, EquipmentTypeInput, IdName } from "@/types/maintenance-system";
import { ListSkeleton, LoadError } from "./states";
import { TypeFieldsEditor } from "./type-fields-editor";

/** The combobox value of a group that does not exist yet. */
const NEW_GROUP = "new";

/** Catalog → Equipment: the types by group and which issues each one is linked to. */
export function EquipmentTypesTab() {
  const t = useTranslations("maintenanceSystem");
  const { canAccessRoute } = useAuth();
  const canAdd = canAccessRoute({ service: "Maintenance", method: "POST", path: "/equipment-types" });
  const canEdit = canAccessRoute({ service: "Maintenance", method: "PATCH", path: "/equipment-types/placeholder" });
  const { types, groups, isLoading, error, refresh } = useEquipmentTypes();
  const [search, setSearch] = useState("");
  /** A type id, "new", or nothing. */
  const [editing, setEditing] = useState<number | "new" | null>(null);

  const sections = useMemo(() => {
    const q = search.trim().toLowerCase();
    const found = q
      ? types.filter((type) => [type.name, type.group.name, ...type.issues.map((i) => i.title)].some((v) => v.toLowerCase().includes(q)))
      : types;
    return groups
      .map((group) => ({ group, types: found.filter((type) => type.group.id === group.id) }))
      .filter((s) => s.types.length > 0);
  }, [types, groups, search]);

  async function done() {
    setEditing(null);
    await refresh();
  }

  if (isLoading) return <ListSkeleton />;

  return (
    <div className="space-y-4">
      <p className="rounded-md border bg-muted/40 px-3 py-2 text-sm">{t("storeProfile.linkEffect")}</p>
      {error && <LoadError message={error.message} onRetry={() => void refresh()} />}

      {editing === "new" ? (
        <TypeEditor type={null} types={types} groups={groups} onCancel={() => setEditing(null)} onSaved={done} />
      ) : (
        canAdd && (
          <Button size="sm" onClick={() => setEditing("new")}>
            <Plus className="me-1.5 h-4 w-4" aria-hidden="true" />
            {t("storeProfile.addType")}
          </Button>
        )
      )}

      <Input
        type="search"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        placeholder={t("storeProfile.searchType")}
        aria-label={t("storeProfile.searchType")}
      />

      {sections.length === 0 && !error && <p className="py-4 text-center text-sm text-muted-foreground">{t("payments.noMatches")}</p>}

      {sections.map(({ group, types: inGroup }) => (
        <section key={group.id} className="space-y-1">
          <h3 className="border-b pb-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground">{group.name}</h3>
          <ul className="divide-y">
            {inGroup.map((type) => (
              <li key={type.id} className="py-2">
                {editing === type.id ? (
                  <TypeEditor type={type} types={types} groups={groups} onCancel={() => setEditing(null)} onSaved={done} />
                ) : (
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-medium">{type.name}</p>
                      <p className="text-xs text-muted-foreground">
                        {type.issues.length ? type.issues.map((i) => i.title).join(", ") : t("storeProfile.noIssuesLinked")}
                      </p>
                      {type.fields.length > 0 && (
                        <p className="text-xs text-muted-foreground">
                          {t("storeProfile.fieldsList", { names: type.fields.map((f) => f.name).join(", ") })}
                        </p>
                      )}
                    </div>
                    {canEdit && (
                      <Button variant="ghost" size="sm" onClick={() => setEditing(type.id)}>
                        <Pencil className="me-1 h-3.5 w-3.5" aria-hidden="true" />
                        {t("common.edit")}
                      </Button>
                    )}
                  </div>
                )}
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

function TypeEditor({
  type,
  types,
  groups,
  onCancel,
  onSaved,
}: {
  type: EquipmentType | null;
  types: EquipmentType[];
  groups: IdName[];
  onCancel: () => void;
  onSaved: () => Promise<void>;
}) {
  const t = useTranslations("maintenanceSystem");
  const { issues } = useCatalogIssues();
  const [name, setName] = useState(type?.name ?? "");
  const [group, setGroup] = useState<string>(type ? String(type.group.id) : "");
  const [newGroup, setNewGroup] = useState("");
  const [issueIds, setIssueIds] = useState<number[]>(type?.issues.map((i) => i.id) ?? []);
  const [fields, setFields] = useState<EquipmentTypeFieldInput[]>(type?.fields ?? []);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const prefix = `equipment-type-${type?.id ?? "new"}`;

  const groupOptions = useMemo(
    () => [
      {
        options: [
          ...groups.map((g) => ({ value: String(g.id), label: g.name })),
          ...(newGroup ? [{ value: NEW_GROUP, label: newGroup }] : []),
        ],
      },
    ],
    [groups, newGroup],
  );
  // A linked issue that was since deleted stays listed.
  const issueOptions = useMemo(() => {
    const list = issues.map((i) => ({ value: i.id, label: i.title }));
    for (const i of type?.issues ?? []) if (!list.some((o) => o.value === i.id)) list.push({ value: i.id, label: i.title });
    return list;
  }, [issues, type]);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const found: Record<string, string> = {};
    const clean = tidyName(name);
    if (!clean) found.name = t("storeProfile.nameRequired");
    else if (types.some((other) => other.id !== type?.id && nameKey(other.name) === nameKey(clean))) {
      found.name = t("storeProfile.typeTaken");
    }
    if (!group) found.group_id = t("storeProfile.groupRequired");
    const fieldKeys = fields.map((f) => nameKey(f.name)).filter(Boolean);
    if (new Set(fieldKeys).size !== fieldKeys.length) found.fields = t("storeProfile.fieldTaken");
    // Clearing a name is not how a field is removed: the X is.
    else if (fields.some((f) => f.id && !f.name.trim())) found.fields = t("storeProfile.fieldNameRequired");
    setErrors(found);
    setFormError(null);
    if (Object.keys(found).length) return;

    const input: EquipmentTypeInput = {
      name: clean,
      ...(group === NEW_GROUP ? { groupName: newGroup } : { groupId: Number(group) }),
      issueIds,
      fields: fields.filter((f) => f.name.trim()),
    };
    setBusy(true);
    try {
      if (type) await maintenanceStoreProfileService.updateType(type.id, input);
      else await maintenanceStoreProfileService.createType(input);
      toast.success(t("common.saved"));
      await onSaved();
    } catch (err) {
      const fields = getTicketsFieldErrors(err);
      const issueError = Object.entries(fields).find(([k]) => k.startsWith("issue_ids"))?.[1];
      setErrors({ ...fields, ...(issueError ? { issue_ids: issueError } : {}) });
      setFormError(err instanceof MaintenanceTicketsError ? err.message : t("common.saveError"));
    } finally {
      setBusy(false);
    }
  }

  const groupError = errors.group_id ?? errors.group_name;

  return (
    <form onSubmit={save} className="space-y-3 rounded-md border bg-background p-3" noValidate>
      <FormField id={`${prefix}-name`} label={t("common.name")} required error={errors.name}>
        <Input
          id={`${prefix}-name`}
          value={name}
          onChange={(e) => setName(e.target.value)}
          autoComplete="off"
          aria-invalid={Boolean(errors.name)}
          aria-describedby={describedBy(`${prefix}-name`, errors.name)}
          autoFocus
        />
      </FormField>
      <FormField id={`${prefix}-group`} label={t("storeProfile.group")} required error={groupError}>
        <EntityCombobox
          id={`${prefix}-group`}
          groups={groupOptions}
          value={group || null}
          onChange={(v) => setGroup(v ?? "")}
          placeholder={t("storeProfile.pickGroup")}
          searchPlaceholder={t("storeProfile.groupSearch")}
          emptyText={t("payments.noMatches")}
          invalid={Boolean(groupError)}
          footer={(query, close) => {
            const typed = tidyName(query);
            return typed && !groups.some((g) => nameKey(g.name) === nameKey(typed)) ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="w-full justify-start"
                onClick={() => {
                  setNewGroup(typed);
                  setGroup(NEW_GROUP);
                  close();
                }}
              >
                <Plus className="me-1.5 h-4 w-4" aria-hidden="true" />
                {t("storeProfile.addNamed", { name: typed })}
              </Button>
            ) : (
              <p className="px-2 py-1 text-xs text-muted-foreground">{t("storeProfile.typeToAdd")}</p>
            );
          }}
        />
      </FormField>
      <FormField id={`${prefix}-issues`} label={t("storeProfile.linkedIssues")} error={errors.issue_ids}>
        <MultiSelect<number>
          options={issueOptions}
          selected={issueIds}
          onChange={setIssueIds}
          placeholder={t("storeProfile.pickIssues")}
          searchPlaceholder={t("storeProfile.searchIssues")}
          emptyText={t("payments.noMatches")}
        />
        {issueIds.length > 0 && (
          <p className="text-xs text-muted-foreground">
            {issueOptions.filter((o) => issueIds.includes(o.value)).map((o) => o.label).join(", ")}
          </p>
        )}
      </FormField>
      <FormField id={`${prefix}-fields`} label={t("storeProfile.fields")} help={t("storeProfile.fieldsHelp")} error={errors.fields}>
        <TypeFieldsEditor id={`${prefix}-fields`} fields={fields} onChange={setFields} />
      </FormField>
      {formError && <p role="alert" className="text-sm text-destructive">{formError}</p>}
      <div className="flex gap-2">
        <Button type="submit" size="sm" disabled={busy}>
          {busy && <Loader2 className="me-1.5 h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
          {t("common.save")}
        </Button>
        <Button type="button" size="sm" variant="ghost" onClick={onCancel} disabled={busy}>{t("common.cancel")}</Button>
      </div>
    </form>
  );
}
