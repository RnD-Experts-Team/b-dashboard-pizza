"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft, Backpack, ChevronRight, RefreshCw, Route, UserX, WifiOff, type LucideIcon } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useHeldStock } from "@/lib/hooks/use-storage";
import { formatQuantity } from "@/lib/maintenance/money";
import { useMyTrips } from "@/lib/hooks/use-trip-portal";
import { TRIP_STATE_TONE } from "@/lib/maintenance-trips";
import { TRIP_STATES, vocabText } from "@/lib/maintenance/vocabulary";
import { cn } from "@/lib/utils";
import { formatDateOnlyWithWeekday } from "@/lib/utils/date-display";
import type { PublicTrip } from "@/types/maintenance-system";
import { BigButton } from "./portal-bits";
import { stopName, TripPortal } from "./trip-portal";

const PAGE = 25;

/**
 * The signed-in technician's trips (docs/MAINTENANCE-UI.md §4): the ones ahead,
 * the one he is clocked in on first, and the ones behind him. Opening one is
 * the same page his link opens (`?trip=ID`).
 */
export function MyTrips() {
  const t = useTranslations("maintenanceSystem");
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const tripId = Number(params.get("trip")) || null;
  const [status, setStatus] = useState<"open" | "closed">("open");

  if (tripId) {
    return (
      <div className="space-y-4">
        <Button variant="ghost" className="-ms-2 min-h-12 gap-2 text-base" onClick={() => router.push(pathname)}>
          <ArrowLeft className="size-5 rtl:rotate-180" aria-hidden="true" />
          {t("myTrips.all")}
        </Button>
        <TripPortal key={tripId} tripRef={tripId} />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-lg space-y-4">
      <PageHeader title={t("myTrips.title")} />
      <PartsWithYou />
      <Tabs value={status} onValueChange={(v) => setStatus(v as "open" | "closed")}>
        <TabsList className="h-12 w-full">
          <TabsTrigger value="open" className="text-base">
            {t("myTrips.open")}
          </TabsTrigger>
          <TabsTrigger value="closed" className="text-base">
            {t("myTrips.past")}
          </TabsTrigger>
        </TabsList>
      </Tabs>
      <TripList key={status} status={status} onOpen={(id) => router.push(`${pathname}?trip=${id}`)} />
    </div>
  );
}

const PARTS_NAMED = 3;

/** What he still has with him from the storage, one tap from using it or bringing it back. */
function PartsWithYou() {
  const t = useTranslations("maintenanceSystem");
  const locale = useLocale();
  const { own } = useHeldStock();
  if (!own?.items.length) return null;
  const named = own.items.slice(0, PARTS_NAMED).map((i) => `${i.part.name} × ${formatQuantity(i.quantity)}`);
  const more = own.items.length - named.length;
  return (
    <Link
      href={`/${locale}/dashboard/storage?tab=held`}
      className="flex items-center gap-3 rounded-2xl border bg-card p-4 transition-colors hover:bg-muted/40 focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
    >
      <Backpack className="size-6 shrink-0 text-muted-foreground" aria-hidden="true" />
      <span className="min-w-0 flex-1">
        <span className="block text-base font-medium">{t("storage.held.partsWithYou", { count: own.items.length })}</span>
        <span className="block text-sm text-muted-foreground">
          {named.join(" · ")}
          {more > 0 && ` · ${t("storage.held.andMore", { count: more })}`}
        </span>
      </span>
      <ChevronRight className="size-5 shrink-0 text-muted-foreground rtl:rotate-180" aria-hidden="true" />
    </Link>
  );
}

function TripList({ status, onOpen }: { status: "open" | "closed"; onOpen: (id: number) => void }) {
  const t = useTranslations("maintenanceSystem");
  const [perPage, setPerPage] = useState(PAGE);
  const { data, isLoading, isRefreshing, error, refresh } = useMyTrips(status, perPage);

  if (!data) {
    if (isLoading) return <Skeleton className="h-40 w-full rounded-2xl" />;
    return (
      <Message icon={WifiOff} title={t("myTrips.trouble")} body={error?.message ?? t("tripPortal.offline")}>
        <BigButton icon={<RefreshCw aria-hidden="true" />} busy={isRefreshing} onClick={() => void refresh()}>
          {t("common.retry")}
        </BigButton>
      </Message>
    );
  }
  if (!data.technician) return <Message icon={UserX} title={t("myTrips.notLinkedTitle")} body={t("myTrips.notLinked")} />;
  if (!data.trips.length) {
    return <Message icon={Route} title={t(status === "open" ? "myTrips.noneOpen" : "myTrips.nonePast")} />;
  }

  // The one he is clocked in on is the one to go on with, whatever its day.
  const trips = [...data.trips.filter((trip) => trip.onClock), ...data.trips.filter((trip) => !trip.onClock)];
  return (
    <div className="space-y-3">
      <ul className="space-y-3">
        {trips.map((trip) => (
          <li key={trip.id}>
            <TripCard trip={trip} onOpen={() => onOpen(trip.id)} />
          </li>
        ))}
      </ul>
      {data.trips.length < data.total && (
        <BigButton variant="outline" busy={isRefreshing || isLoading} onClick={() => setPerPage(perPage + PAGE)}>
          {t("myTrips.more")}
        </BigButton>
      )}
    </div>
  );
}

function TripCard({ trip, onOpen }: { trip: PublicTrip; onOpen: () => void }) {
  const t = useTranslations("maintenanceSystem");
  const stops = trip.stops.filter((s) => !s.mistaken);
  return (
    <button
      type="button"
      onClick={onOpen}
      className={cn(
        "w-full space-y-3 rounded-2xl border bg-card p-4 text-start transition-colors hover:bg-muted/40 focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none",
        trip.onClock && "border-primary ring-2 ring-primary/30",
      )}
    >
      <span className="flex items-center justify-between gap-3">
        <span className="font-heading text-xl font-semibold">{formatDateOnlyWithWeekday(trip.plannedDate)}</span>
        <ChevronRight className="size-5 shrink-0 text-muted-foreground rtl:rotate-180" aria-hidden="true" />
      </span>
      {trip.onClock && (
        <span className={cn("inline-flex rounded-full px-3 py-1 text-base font-medium", TRIP_STATE_TONE[trip.state])}>
          {vocabText(t, TRIP_STATES[trip.state])}
        </span>
      )}
      {stops.length ? (
        stops.map((stop) => (
          <span key={stop.id} className="block text-base">
            <span className={cn("font-medium", stop.status === "done" && "text-muted-foreground")}>{stopName(stop, t)}</span>
            {!!stop.issues.length && <span className="block text-muted-foreground">{stop.issues.map((i) => i.title).join(" · ")}</span>}
          </span>
        ))
      ) : (
        <span className="block text-base text-muted-foreground">{t("myTrips.noStores")}</span>
      )}
    </button>
  );
}

function Message({ icon: Icon, title, body, children }: { icon: LucideIcon; title: string; body?: string; children?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed px-6 py-12 text-center">
      <Icon className="size-9 text-muted-foreground" aria-hidden="true" />
      <p className="font-heading text-xl font-semibold">{title}</p>
      {body && <p className="text-base text-muted-foreground">{body}</p>}
      {children}
    </div>
  );
}
