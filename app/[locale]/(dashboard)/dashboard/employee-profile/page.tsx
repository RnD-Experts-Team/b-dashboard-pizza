"use client";

import { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { EmployeeTasksTab } from "@/components/perfect-day/employee-tasks-tab";
import { EmployeeSkillsPanel } from "@/components/skills/employee-skills-panel";
import { EmployeeRatingsSection } from "@/components/shared/employee-ratings-section";
import { useAuthStore } from "@/lib/auth/auth.store";
import { useSelectedStoreStore } from "@/lib/store/selected-store.store";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useEmployeeOperational } from "@/lib/hooks/use-employee-operational";
import {
  AlertCircle,
  ArrowLeft,
  Briefcase,
  Building2,
  Calendar,
  User,
  Heart,
  Shirt,
  TrendingUp,
} from "lucide-react";
import type { OpStatusHistory, OpEmployeeStore, OpObsession } from "@/types/employee-operational.types";

/** Placeholder sizes while the profile and its score card load. */
const INFO_SKELETON_COUNT = 4;
const TABLE_SKELETON_ROWS = 5;

function formatDate(raw: string | null | undefined): string {
  if (!raw) return "—";
  const d = new Date(raw);
  if (isNaN(d.getTime())) return raw;
  return d.toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

function capitalize(s: string | null | undefined): string {
  if (!s) return "—";
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function InfoItem({
  icon: Icon,
  label,
  value,
}: {
  icon: React.ElementType;
  label: string;
  value: React.ReactNode;
}) {
  return (
    <div className="flex items-start gap-2.5">
      <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-muted/60">
        <Icon className="h-3.5 w-3.5 text-muted-foreground" />
      </div>
      <div className="min-w-0">
        <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
          {label}
        </p>
        <p className="text-sm font-medium">{value ?? "—"}</p>
      </div>
    </div>
  );
}

function ProfileSkeleton() {
  return (
    <Card className="overflow-hidden border-border/50">
      <div className="h-14 bg-muted/40" />
      <CardContent className="p-6 pt-0 -mt-8">
        <div className="flex gap-4">
          <Skeleton className="h-20 w-20 rounded-full border-4 border-background shrink-0" />
          <div className="flex-1 pt-6 space-y-2">
            <Skeleton className="h-6 w-48" />
            <Skeleton className="h-4 w-32" />
          </div>
        </div>
        <div className="mt-5 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
          {Array.from({ length: INFO_SKELETON_COUNT }).map((_, i) => (
            <div key={i} className="space-y-1.5">
              <Skeleton className="h-3 w-16" />
              <Skeleton className="h-4 w-24" />
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}

function OperationalTableSkeleton() {
  return (
    <div className="overflow-hidden rounded-lg border border-border/60">
      <div className="grid grid-cols-[10rem_1fr_9rem] border-b bg-muted/40 px-5 py-3">
        <Skeleton className="h-3 w-10" />
        <Skeleton className="h-3 w-14" />
        <Skeleton className="ml-auto h-3 w-10" />
      </div>
      {Array.from({ length: TABLE_SKELETON_ROWS }).map((_, i) => (
        <div key={i} className="grid grid-cols-[10rem_1fr_9rem] items-center border-b px-5 py-3.5 last:border-0">
          <Skeleton className="h-4 w-24" />
          <Skeleton className="h-4 w-40" />
          <Skeleton className="ml-auto h-6 w-16 rounded-md" />
        </div>
      ))}
    </div>
  );
}

function ErrorBanner({
  message,
  onRetry,
  onDismiss,
}: {
  message: string;
  onRetry: () => void;
  onDismiss: () => void;
}) {
  return (
    <div className="flex items-start gap-3 rounded-md border border-destructive/50 bg-destructive/10 p-4">
      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
      <div className="flex-1">
        <p className="text-sm text-destructive">{message}</p>
        <div className="mt-3 flex gap-2">
          <Button variant="outline" size="sm" onClick={onRetry}>Retry</Button>
          <Button variant="ghost" size="sm" onClick={onDismiss}>Dismiss</Button>
        </div>
      </div>
    </div>
  );
}

function Pagination({
  currentPage,
  lastPage,
  isLoading,
  onPrev,
  onNext,
}: {
  currentPage: number;
  lastPage: number;
  isLoading: boolean;
  onPrev: () => void;
  onNext: () => void;
}) {
  if (lastPage <= 1) return null;
  return (
    <div className="mt-4 flex items-center justify-end gap-2 text-sm">
      <Button variant="outline" size="sm" onClick={onPrev} disabled={currentPage <= 1 || isLoading}>
        Previous
      </Button>
      <span className="text-muted-foreground">Page {currentPage} of {lastPage}</span>
      <Button variant="outline" size="sm" onClick={onNext} disabled={currentPage >= lastPage || isLoading}>
        Next
      </Button>
    </div>
  );
}

function EmployeeProfileContent() {
  const tNotes = useTranslations("perfectDay.employeeTasks");
  const router = useRouter();
  const searchParams = useSearchParams();

  const storeId = searchParams.get("storeId");
  const employeeIdRaw = searchParams.get("employeeId");
  const employeeIdNum = employeeIdRaw ? parseInt(employeeIdRaw, 10) : null;
  const isValidParams =
    !!storeId &&
    employeeIdNum !== null &&
    !isNaN(employeeIdNum) &&
    employeeIdNum > 0;

  const { selectedStore } = useSelectedStoreStore();
  const { canAccessRoute, overviewStores } = useAuthStore();
  const effectiveStoreId = selectedStore?.id ?? overviewStores?.[0]?.id;
  const canSeeSkills =
    isValidParams &&
    canAccessRoute({ service: "Operations", method: "GET", path: "/v1/stores/*/employees/*/skills", storeId: effectiveStoreId });

  const [opPage, setOpPage] = useState(1);

  const {
    employee,
    entries,
    isLoading: opLoading,
    error: opError,
    currentPage: opCurrentPage,
    lastPage: opLastPage,
    total: opTotal,
    refetch: opRefetch,
    clearError: opClearError,
  } = useEmployeeOperational(
    isValidParams ? storeId : null,
    isValidParams ? employeeIdNum : null,
    opPage,
    {}
  );

  if (!isValidParams) {
    return (
      <div className="space-y-6">
        <Button variant="ghost" size="sm" onClick={() => router.back()} className="-ml-2 gap-2">
          <ArrowLeft className="h-4 w-4" /> Back
        </Button>
        <div className="flex items-start gap-3 rounded-md border border-destructive/50 bg-destructive/10 p-4">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
          <p className="text-sm text-destructive">
            Employee not found. Please navigate here from the employee list.
          </p>
        </div>
      </div>
    );
  }

  const fullName = employee
    ? [employee.first_name, employee.middle_name, employee.last_name]
        .filter(Boolean)
        .join(" ") || `Employee #${employeeIdNum}`
    : `Employee #${employeeIdNum}`;

  const initials = employee
    ? [employee.first_name?.[0], employee.last_name?.[0]]
        .filter(Boolean)
        .join("")
        .toUpperCase()
    : "";

  const statusHistories = (employee?.status_histories ?? []) as OpStatusHistory[];
  const currentStatus = statusHistories[0] ?? null;

  const employeeStores = (employee?.stores ?? []) as OpEmployeeStore[];
  const currentStore = employeeStores[0] ?? null;
  const storeNumber = currentStore?.store?.store_number ?? storeId;
  const storeLabel = storeNumber ? ` · Store ${storeNumber}` : "";
  // Notes & reports reads every store the employee works at; the profile's own store comes first.
  const taskStores = [storeId, ...employeeStores.map((entry) => entry.store?.store_number)].filter((n): n is string => !!n);

  const obsession = employee?.obsession as OpObsession | null;
  const imageUrl = (obsession?.image_url ?? (employee as Record<string, unknown> | null)?.image_url) as string | null ?? null;

  return (
    <div className="space-y-6">
      {/* Back */}
      <Button variant="ghost" size="sm" onClick={() => router.back()} className="-ml-2 gap-2">
        <ArrowLeft className="h-4 w-4" /> Back
      </Button>

      {/* ── Employee profile card ── */}
      {opLoading && !employee && <ProfileSkeleton />}
      {employee && (
        <Card className="overflow-hidden border-border/50 shadow-sm">
          {/* Decorative header strip */}
          <div className="h-14 bg-gradient-to-r from-muted/60 via-muted/40 to-muted/20 border-b border-border/40" />

          <CardContent className="p-6 pt-0 -mt-10 relative">
            <div className="flex flex-col sm:flex-row items-start gap-5">
              {/* Avatar */}
              <div className="relative shrink-0">
                <Avatar className="h-20 w-20 border-4 border-background shadow ring-1 ring-border/50">
                  <AvatarImage src={imageUrl ?? undefined} alt={fullName} className="object-cover" />
                  <AvatarFallback className="text-xl font-bold bg-primary/10 text-primary">
                    {initials || <User className="h-8 w-8 opacity-40" />}
                  </AvatarFallback>
                </Avatar>
                {employee.employment_type && (
                  <div className="absolute -bottom-2.5 inset-x-0 flex justify-center">
                    <Badge className="text-[10px] px-1.5 py-0 h-4 border-background capitalize shadow-sm">
                      {String(employee.employment_type)}
                    </Badge>
                  </div>
                )}
              </div>

              {/* Name + status + meta grid */}
              <div className="flex-1 pt-2 sm:pt-6">
                <div className="flex flex-wrap items-center gap-2 mb-0.5">
                  <h1 className="text-xl font-bold tracking-tight">{fullName}</h1>
                  {currentStatus?.status && (
                    <Badge variant="secondary" className="capitalize text-xs">
                      {currentStatus.status}
                    </Badge>
                  )}
                </div>
                <p className="text-sm text-muted-foreground mb-5">
                  Employee #{employeeIdNum}
                  {storeLabel}
                </p>

                <div className="grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-3 lg:grid-cols-4">
                  {employee.gender && (
                    <InfoItem icon={User} label="Gender" value={capitalize(String(employee.gender))} />
                  )}
                  {obsession?.birth_date && (
                    <InfoItem icon={Calendar} label="Date of Birth" value={formatDate(obsession.birth_date)} />
                  )}
                  {obsession?.t_shirt && (
                    <InfoItem icon={Shirt} label="T-Shirt Size" value={String(obsession.t_shirt)} />
                  )}
                  {obsession?.religion && (
                    <InfoItem icon={Heart} label="Religion" value={capitalize(String(obsession.religion))} />
                  )}
                  {currentStatus && (
                    <InfoItem
                      icon={Briefcase}
                      label="Status Since"
                      value={formatDate(currentStatus.effective_date)}
                    />
                  )}
                  {currentStore?.effective_date && (
                    <InfoItem
                      icon={Building2}
                      label="Joined Store"
                      value={formatDate(currentStore.effective_date)}
                    />
                  )}
                </div>

                {/* Status history strip */}
                {statusHistories.length > 1 && (
                  <>
                    <Separator className="my-4" />
                    <div>
                      <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground mb-2">
                        Status History
                      </p>
                      <div className="flex flex-wrap gap-2">
                        {statusHistories.map((h) => (
                          <div
                            key={h.id}
                            className="flex items-center gap-1.5 rounded-md border border-border/50 bg-muted/30 px-2.5 py-1 text-xs"
                          >
                            <span className="capitalize font-medium">{h.status}</span>
                            {h.effective_date && (
                              <span className="text-muted-foreground">
                                · {formatDate(h.effective_date)}
                              </span>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  </>
                )}

                {/* Personal notes */}
                {obsession?.notes && (
                  <>
                    <Separator className="my-4" />
                    <p className="text-xs text-muted-foreground italic">{obsession.notes}</p>
                  </>
                )}
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {/* ── Shift ratings and notes (Data engine); hides itself on a 403 ── */}
      <EmployeeRatingsSection storeId={storeId} employeeId={employeeIdNum} />

      {/* ── Tabs ── */}
      <Tabs defaultValue="operational">
        <TabsList>
          <TabsTrigger value="operational">
            Score Card
            {!opLoading && !opError && opTotal !== null && opTotal > 0 && (
              <Badge variant="secondary" className="ms-2 text-xs">{opTotal}</Badge>
            )}
          </TabsTrigger>
          <TabsTrigger value="notes">{tNotes("title")}</TabsTrigger>
          {canSeeSkills && <TabsTrigger value="skills">Skills</TabsTrigger>}
        </TabsList>

        {/* ── Operational History ── */}
        <TabsContent value="operational" className="mt-4" tabIndex={-1}>
          {opError && (
            <ErrorBanner message={opError} onRetry={opRefetch} onDismiss={opClearError} />
          )}

          {opLoading && !entries.length ? (
            <OperationalTableSkeleton />
          ) : (
            <div className="overflow-hidden rounded-lg border border-border/60">
              <Table>
                <TableHeader>
                  <TableRow className="bg-muted/40 hover:bg-muted/40">
                    <TableHead className="w-44 pl-5 text-[11px] font-semibold uppercase tracking-widest text-muted-foreground/70">Date</TableHead>
                    <TableHead className="w-64 text-[11px] font-semibold uppercase tracking-widest text-muted-foreground/70">Metric</TableHead>
                    <TableHead className="text-left text-[11px] font-semibold uppercase tracking-widest text-muted-foreground/70">Value</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {entries.length === 0 ? (
                    <TableRow className="hover:bg-transparent">
                      <TableCell colSpan={3} className="py-16 text-center">
                        <div className="flex flex-col items-center gap-3">
                          <div className="flex h-14 w-14 items-center justify-center rounded-full bg-muted/60 ring-1 ring-border">
                            <TrendingUp className="h-6 w-6 text-muted-foreground/40" />
                          </div>
                          <div className="space-y-1">
                            <p className="text-sm font-medium text-muted-foreground">No operational records</p>
                            <p className="text-xs text-muted-foreground/60">Performance data will appear here once recorded.</p>
                          </div>
                        </div>
                      </TableCell>
                    </TableRow>
                  ) : (
                    entries.map((entry, i) => (
                      <TableRow key={`${entry.metric_date}-${entry.column_key}-${i}`} className="border-l-2 border-l-transparent transition-colors hover:border-l-primary/60 hover:bg-muted/20">
                        <TableCell className="w-44 pl-5 text-sm text-muted-foreground">{formatDate(entry.metric_date)}</TableCell>
                        <TableCell className="w-64 text-sm font-medium">{entry.column_name}</TableCell>
                        <TableCell className="text-left">
                          <span className="inline-flex items-center rounded-md bg-muted px-2.5 py-1 font-mono text-xs font-semibold tabular-nums">
                            {entry.value_numeric != null
                              ? entry.value_numeric
                              : entry.value || <span className="text-muted-foreground/60">—</span>}
                          </span>
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </div>
          )}

          {!opError && entries.length > 0 && (
            <Pagination
              currentPage={opCurrentPage}
              lastPage={opLastPage}
              isLoading={opLoading}
              onPrev={() => setOpPage((p) => p - 1)}
              onNext={() => setOpPage((p) => p + 1)}
            />
          )}
        </TabsContent>

        {/* ── Notes & reports (Perfect Day tasks about this employee) ── */}
        <TabsContent value="notes" className="mt-4" tabIndex={-1}>
          <EmployeeTasksTab employeeId={employeeIdNum} employeeName={fullName} stores={taskStores} />
        </TabsContent>

        {/* ── Skills (OperationsPizza) ── */}
        {canSeeSkills && storeId && (
          <TabsContent value="skills" className="mt-4" tabIndex={-1}>
            <EmployeeSkillsPanel storeCode={storeId} employeeId={String(employeeIdNum)} />
          </TabsContent>
        )}
      </Tabs>
    </div>
  );
}

export default function EmployeeProfilePage() {
  return (
    <Suspense
      fallback={
        <div className="space-y-6">
          <Skeleton className="h-8 w-24" />
          <Skeleton className="h-48 w-full rounded-xl" />
          <Skeleton className="h-8 w-64" />
          <Skeleton className="h-64 w-full" />
        </div>
      }
    >
      <EmployeeProfileContent />
    </Suspense>
  );
}
