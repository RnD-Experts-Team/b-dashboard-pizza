"use client";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { AlertCircle, RefreshCw, WifiOff } from "lucide-react";
import { cn } from "@/lib/utils";
import { errorCodeLabel, type SchedulingError } from "@/lib/scheduling/errors";

/**
 * Inline display for a scheduling failure.
 *
 * The server's own message is the headline, because it is the only part that
 * tells the user what actually happened — "This employee already has an
 * overlapping shift" is actionable, "Request failed with status code 409" is
 * not. The error code appears as a small supporting badge, and per-field
 * validation messages are listed beneath so a form failure is specific.
 */

interface ScheduleErrorAlertProps {
  error: SchedulingError | null;
  /** Shown above the message, e.g. "Couldn't save this shift". */
  title?: string;
  onRetry?: () => void;
  onDismiss?: () => void;
  /** The way out of this particular failure, when there is one. */
  action?: { label: string; onClick: () => void };
  className?: string;
  compact?: boolean;
}

/**
 * A wait, in words.
 *
 * This printed raw seconds, which was tolerable while every retry-after was a
 * handful of seconds. The TCP daily quota resets at midnight, so the same field
 * now carries values like 43200 — "try again in about 43200s" is not something
 * anyone can act on.
 */
function formatRetryWait(seconds: number): string {
  if (seconds < 90) return `${Math.max(1, Math.round(seconds))}s`;
  const mins = Math.round(seconds / 60);
  if (mins < 90) return `${mins} minute${mins === 1 ? "" : "s"}`;
  const hours = Math.round(seconds / 3600);
  return `${hours} hour${hours === 1 ? "" : "s"}`;
}

export function ScheduleErrorAlert({
  error,
  title,
  onRetry,
  onDismiss,
  action,
  className,
  compact = false,
}: ScheduleErrorAlertProps) {
  if (!error) return null;

  const label = errorCodeLabel(error.code);
  const isTransport =
    error.code === "TIMEOUT" ||
    error.code === "UPSTREAM_ERROR" ||
    error.status === null;
  const fields = Object.entries(error.fieldErrors);

  return (
    <Alert
      variant="destructive"
      className={cn("text-start", compact && "py-2.5", className)}
    >
      {isTransport ? (
        <WifiOff className="h-4 w-4" />
      ) : (
        <AlertCircle className="h-4 w-4" />
      )}

      {title && (
        <AlertTitle className="flex items-center gap-2">
          <span>{title}</span>
          {label && (
            <Badge
              variant="outline"
              className="border-current/30 text-[9px] font-normal opacity-80"
            >
              {label}
            </Badge>
          )}
        </AlertTitle>
      )}

      <AlertDescription className="space-y-2">
        {/* The backend's own wording — the part that actually helps. */}
        <p className={cn(!title && "font-medium")}>{error.message}</p>

        {/* Per-field validation detail, when the API rejected specific inputs. */}
        {fields.length > 0 && (
          <ul className="space-y-0.5 ps-4">
            {fields.map(([field, messages]) => (
              <li key={field} className="list-disc text-xs">
                <span className="font-medium capitalize">
                  {field.replace(/_/g, " ")}
                </span>
                : {messages.join(" ")}
              </li>
            ))}
          </ul>
        )}

        {/*
          What the upstream system actually said.
          Smaller and dimmer than the headline on purpose: it is usually a
          sentence written for an engineer, and a manager should be able to skip
          it without feeling they have missed the point. But it is often the
          only part that names the real obstacle, so it cannot be dropped.
        */}
        {error.detail && (
          <p className="text-xs opacity-80">{error.detail}</p>
        )}

        {error.retryAfterSeconds != null && (
          <p className="text-xs opacity-80">
            Try again in about {formatRetryWait(error.retryAfterSeconds)}.
          </p>
        )}

        {/* For a support ticket. Quiet enough to ignore, present enough to quote. */}
        {error.requestId && (
          <p className="font-mono text-[10px] opacity-60">
            Reference {error.requestId}
          </p>
        )}

        {(onRetry || onDismiss || action) && (
          <div className="flex flex-wrap gap-2 pt-0.5">
            {action && (
              <Button
                size="sm"
                variant="outline"
                className="h-7 text-xs"
                onClick={action.onClick}
              >
                {action.label}
              </Button>
            )}
            {onRetry && (
              <Button
                size="sm"
                variant="outline"
                className="h-7 gap-1.5 text-xs"
                onClick={onRetry}
              >
                <RefreshCw className="h-3 w-3" />
                Try again
              </Button>
            )}
            {onDismiss && (
              <Button
                size="sm"
                variant="ghost"
                className="h-7 text-xs"
                onClick={onDismiss}
              >
                Dismiss
              </Button>
            )}
          </div>
        )}
      </AlertDescription>
    </Alert>
  );
}

/**
 * Toast body for a scheduling failure.
 *
 * `sonner` takes a description string, and the server's message belongs there
 * rather than being replaced by a generic one. Field errors are appended so a
 * validation failure is still specific in a toast.
 */
export function toastDescriptionFor(error: SchedulingError): string {
  if (error.details.length > 0) {
    return `${error.message} (${error.details.join(" ")})`;
  }
  return error.message;
}
