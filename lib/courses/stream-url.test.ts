import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { BuilderLesson } from "@/types/courses.types";
import { secureStreamUrl, withSecureStream } from "./stream-url";

const lesson = (url: string, qualityUrl: string): BuilderLesson =>
  ({
    id: 1,
    type: "video",
    title: "L",
    position: 1,
    is_required: true,
    quiz: null,
    video: {
      stream_url: url,
      qualities: [{ key: "high", label: "720p", stream_url: qualityUrl }],
    },
  }) as unknown as BuilderLesson;

describe("secureStreamUrl", () => {
  it("upgrades http to https except on loopback", () => {
    assert.equal(secureStreamUrl("http://x.test/a?s=1"), "https://x.test/a?s=1");
    assert.equal(secureStreamUrl("http://localhost:8000/a"), "http://localhost:8000/a");
    assert.equal(secureStreamUrl("https://x.test/a"), "https://x.test/a");
  });
});

describe("withSecureStream", () => {
  it("returns the same object when every link is already loadable", () => {
    const l = lesson("https://x/a", "https://x/b");
    assert.equal(withSecureStream(l), l);
  });

  it("changes the video and its levels when a link is http", () => {
    const l = lesson("http://x/a", "http://x/b");
    const out = withSecureStream(l);
    assert.notEqual(out, l);
    assert.equal(out.video?.stream_url, "https://x/a");
    assert.equal(out.video?.qualities?.[0].stream_url, "https://x/b");
  });

  it("returns the same object for a lesson without a video link", () => {
    const l = { ...lesson("https://x/a", "https://x/b"), video: null };
    assert.equal(withSecureStream(l), l);
  });
});
