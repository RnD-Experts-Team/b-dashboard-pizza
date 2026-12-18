import type { BuilderLesson, CourseDetail, LearnerCourse, VideoQuality } from "@/types/courses.types";

/**
 * The API signs `stream_url` with whatever scheme it believes it runs on, and on
 * Toolbox testing that is `http://` even though the host only answers over https
 * (plain http → nginx 404, and the page's CSP `media-src` lists the https origin
 * only). The signature covers the path and query, not the scheme, so upgrading the
 * scheme is safe and verified: the same URL over https answers `206` with
 * `Accept-Ranges: bytes` (docs/COURSES.md, "Verified"). Loopback hosts are left
 * alone for local backends. Pure: no React, no network.
 */
export function secureStreamUrl(url: string): string {
  if (!url.startsWith("http://")) return url;
  try {
    const { hostname } = new URL(url);
    if (hostname === "localhost" || hostname === "127.0.0.1" || hostname === "[::1]" || hostname.endsWith(".localhost")) {
      return url;
    }
  } catch {
    return url;
  }
  return `https://${url.slice("http://".length)}`;
}

/** Every level's link made loadable; the same array when nothing changed (a payload from before qualities existed has none). */
function secureQualities(qualities: VideoQuality[] | undefined): VideoQuality[] | undefined {
  if (!qualities) return qualities;
  let changed = false;
  const next = qualities.map((q) => {
    const url = secureStreamUrl(q.stream_url);
    if (url === q.stream_url) return q;
    changed = true;
    return { ...q, stream_url: url };
  });
  return changed ? next : qualities;
}

/** A video with its links made loadable; the same object when nothing changed. */
function secureVideo<V extends { stream_url: string; qualities?: VideoQuality[] }>(video: V): V {
  const url = secureStreamUrl(video.stream_url);
  const qualities = secureQualities(video.qualities);
  if (url === video.stream_url && qualities === video.qualities) return video;
  return { ...video, stream_url: url, qualities };
}

/** A lesson with its video link made loadable. Other lessons, and ones already loadable, pass through as the same object. */
export function withSecureStream<T extends BuilderLesson>(lesson: T): T {
  const video = lesson.video;
  if (!video?.stream_url) return lesson;
  const secured = secureVideo(video);
  return secured === video ? lesson : { ...lesson, video: secured };
}

/** A course whose lessons' video links are loadable; the same object when they already are. */
export function withSecureStreams(course: CourseDetail): CourseDetail {
  if (!course.lessons?.some((l) => l.video?.stream_url)) return course;
  const lessons = course.lessons.map(withSecureStream);
  return lessons.every((l, i) => l === course.lessons[i]) ? course : { ...course, lessons };
}

/** The learner's course with every open video link made loadable (a locked lesson has none). */
export function withSecureLearnerStreams(course: LearnerCourse): LearnerCourse {
  if (!course.lessons?.some((l) => l.video?.stream_url)) return course;
  const lessons = course.lessons.map((l) => {
    if (!l.video?.stream_url) return l;
    const video = secureVideo(l.video);
    return video === l.video ? l : { ...l, video };
  });
  return lessons.every((l, i) => l === course.lessons[i]) ? course : { ...course, lessons };
}
