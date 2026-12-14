import type { BuilderLesson, CourseDetail, LearnerCourse } from "@/types/courses.types";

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

/** A lesson with its video link made loadable. Other lessons pass through untouched. */
export function withSecureStream<T extends BuilderLesson>(lesson: T): T {
  const video = lesson.video;
  if (!video?.stream_url) return lesson;
  const stream_url = secureStreamUrl(video.stream_url);
  return stream_url === video.stream_url ? lesson : { ...lesson, video: { ...video, stream_url } };
}

/** A course whose lessons' video links are loadable. */
export function withSecureStreams(course: CourseDetail): CourseDetail {
  if (!course.lessons?.some((l) => l.video?.stream_url)) return course;
  return { ...course, lessons: course.lessons.map(withSecureStream) };
}

/** The learner's course with every open video link made loadable (a locked lesson has none). */
export function withSecureLearnerStreams(course: LearnerCourse): LearnerCourse {
  if (!course.lessons?.some((l) => l.video?.stream_url)) return course;
  return {
    ...course,
    lessons: course.lessons.map((l) =>
      l.video?.stream_url
        ? { ...l, video: { ...l.video, stream_url: secureStreamUrl(l.video.stream_url) } }
        : l,
    ),
  };
}
