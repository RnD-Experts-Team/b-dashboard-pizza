"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import type { AdminVideo } from "@/types/courses.types";

interface LessonVideoPlayerProps {
  video: AdminVideo;
  title: string;
  /** Re-reads the course: the signed link lives 4 h, a fresh one comes with a fresh read. */
  onRefresh: () => Promise<unknown> | void;
}

/**
 * HQ's own look at a video, right in the lesson row (no button to press first).
 * `#t=0.1` asks the browser to show a frame instead of a black box until Play.
 * The admin `stream_url` has NO seek limit and no speed lock (learners get a
 * different, limited one) and needs no Authorization header: the signature in the
 * URL is the permission. A link that has expired fails to load; "Try again" reads
 * the course for a fresh one.
 */
export function LessonVideoPlayer({ video, title, onRefresh }: LessonVideoPlayerProps) {
  const t = useTranslations("courses.builder.preview");
  const [failed, setFailed] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  return (
    <div className="space-y-1.5" data-slot="lesson-video-player">
      {/* key: a refreshed link is a new element, so the browser tries again */}
      <video
        key={video.stream_url}
        controls
        playsInline
        preload="metadata"
        src={`${video.stream_url}#t=0.1`}
        aria-label={title}
        onError={() => setFailed(true)}
        onLoadedMetadata={() => setFailed(false)}
        className="aspect-video w-full rounded-lg border bg-black"
      />
      {failed && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-2 text-xs text-destructive">
          <span>{t("failed")}</span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-7"
            disabled={refreshing}
            onClick={async () => {
              setRefreshing(true);
              try {
                await onRefresh();
                setFailed(false);
              } finally {
                setRefreshing(false);
              }
            }}
          >
            {refreshing && <Loader2 className="me-1.5 h-3 w-3 animate-spin" />}
            {t("tryAgain")}
          </Button>
        </div>
      )}
    </div>
  );
}
