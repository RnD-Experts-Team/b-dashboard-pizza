"use client";

import { useState } from "react";
import { X } from "lucide-react";
import { useTranslations } from "next-intl";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { employeeItem, type DraftItem } from "@/lib/perfect-day/draft";
import type { EmployeeList } from "../answer-field";

interface EmployeesFieldProps {
  items: DraftItem[];
  onChange: (items: DraftItem[]) => void;
  employees: EmployeeList;
  label: string;
  disabled?: boolean;
}

/** One or more employees: a chip each, and a picker that adds the next (a name field when the list cannot load). */
export function EmployeesField({ items, onChange, employees, label, disabled }: EmployeesFieldProps) {
  const t = useTranslations("perfectDay.answer");
  const [name, setName] = useState("");
  const left = employees.options.filter((option) => !items.some((item) => item.refKey === String(option.value)));

  const addName = () => {
    const typed = name.trim();
    setName("");
    if (typed !== "" && !items.some((item) => item.label === typed)) onChange([...items, employeeItem(null, typed)]);
  };

  return (
    <div className="space-y-2">
      {items.length > 0 && (
        <ul className="flex flex-wrap gap-1.5" aria-label={label}>
          {items.map((item) => (
            <li key={item.key} className="inline-flex max-w-full items-center gap-1 rounded-full border border-border bg-muted/50 py-1 pe-1.5 ps-3 text-xs font-medium">
              <span className="min-w-0 break-words">{item.label}</span>
              {!disabled && (
                <button
                  type="button"
                  onClick={() => onChange(items.filter((other) => other.key !== item.key))}
                  aria-label={t("removeEmployee", { name: item.label })}
                  className="flex size-5 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
                >
                  <X className="size-3" aria-hidden="true" />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {!disabled && employees.error && (
        <Input
          value={name}
          onChange={(e) => setName(e.target.value)}
          onBlur={addName}
          onKeyDown={(e) => e.key === "Enter" && addName()}
          placeholder={t("employeeName")}
          aria-label={label}
          className="h-10 text-sm"
        />
      )}
      {!disabled && !employees.error && (
        <Select
          value=""
          onValueChange={(value) => {
            const picked = employees.options.find((option) => String(option.value) === value);
            if (picked) onChange([...items, employeeItem(picked.value, picked.label)]);
          }}
          disabled={employees.isLoading || left.length === 0}
        >
          <SelectTrigger className="h-10 w-full text-sm" aria-label={label}>
            <SelectValue placeholder={employees.isLoading ? t("loadingEmployees") : t(items.length > 0 ? "addEmployee" : "pickEmployee")} />
          </SelectTrigger>
          <SelectContent>
            {left.map((option) => (
              <SelectItem key={option.value} value={String(option.value)} className="text-sm">
                {option.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
    </div>
  );
}
