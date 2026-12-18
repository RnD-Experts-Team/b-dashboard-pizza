"use client";

import { useState } from "react";
import { GraduationCap } from "lucide-react";
import { cn } from "@/lib/utils";

const SIZES = {
  sm: "h-10 w-[4.5rem]",
  md: "h-16 w-28",
  lg: "aspect-video w-full",
} as const;

/**
 * A course's cover (16:9 frame). The image is shown whole (`object-contain`) on a
 * quiet backdrop, so a cover that isn't 16:9 gets bars rather than a crop.
 * A course with no cover, or one whose image fails to
 * load, shows a quiet tile with the training icon instead of a broken image.
 * The image is decorative: the course title always sits next to it.
 */
export function CourseCover({
  url,
  size = "sm",
  className,
}: {
  url: string | null | undefined;
  size?: keyof typeof SIZES;
  className?: string;
}) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const show = Boolean(url) && failedUrl !== url;

  return (
    <div
      data-slot="course-cover"
      className={cn(
        "relative shrink-0 overflow-hidden rounded-md border bg-muted/50",
        SIZES[size],
        className,
      )}
    >
      {show ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={url as string}
          alt=""
          loading="lazy"
          onError={() => setFailedUrl(url ?? null)}
          // The whole picture, never cropped: a logo or a poster must not lose its edges.
          className="h-full w-full object-contain"
        />
      ) : (
        <div className="flex h-full w-full items-center justify-center text-muted-foreground/60">
          <GraduationCap className={cn(size === "sm" ? "h-4 w-4" : "h-6 w-6")} aria-hidden />
        </div>
      )}
    </div>
  );
}
