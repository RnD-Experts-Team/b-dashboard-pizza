import { useLocale, useTranslations } from "next-intl";
import { AlertTriangle, LogIn, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import type { CleaningError } from "@/lib/api/services/cleaning.service";

export function CleaningErrorState({
  error,
  onRetry,
}: {
  error: CleaningError;
  onRetry?: () => void;
}) {
  const t = useTranslations("cleaningChart.errorState");
  const locale = useLocale();
  const isSync = error.code === "NOT_SYNCED";
  const isForbidden = error.code === "FORBIDDEN";
  // A 401 (no/expired token) is the one failure the user fixes by signing in again.
  // Cleaning calls use bare axios on purpose (no auto-logout), so the way out is a
  // button — never a silent redirect.
  const isUnauthorized = error.code === "UNAUTHORIZED";

  return (
    <Card className="border-destructive/30">
      <CardContent className="flex flex-col items-center gap-3 py-10 text-center">
        <AlertTriangle className="h-8 w-8 text-destructive" />
        <div className="space-y-1">
          <p className="font-medium">
            {isSync
              ? t("notAvailable")
              : isUnauthorized
                ? t("signInTitle")
                : isForbidden
                  ? t("noPermission")
                  : t("somethingWrong")}
          </p>
          <p className="text-sm text-muted-foreground">
            {isUnauthorized ? t("signInDescription") : error.message}
          </p>
        </div>
        {isUnauthorized && (
          <Button size="sm" onClick={() => window.location.assign(`/${locale}/auth/login`)}>
            <LogIn className="me-2 h-4 w-4" />
            {t("signIn")}
          </Button>
        )}
        {onRetry && !isUnauthorized && error.code !== "FORBIDDEN" && (
          <Button variant="outline" size="sm" onClick={onRetry}>
            <RefreshCw className="me-2 h-4 w-4" />
            {t("retry")}
          </Button>
        )}
      </CardContent>
    </Card>
  );
}
