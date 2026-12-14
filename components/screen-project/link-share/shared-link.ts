/**
 * A link a manager shares to a station instead of sharing their screen: a
 * YouTube video, a YouTube playlist (optionally starting at one of its videos),
 * or a direct video file. The station plays it itself, so nothing is captured
 * or streamed from the manager's device.
 */
export type SharedLink =
  | { kind: "youtube"; url: string; videoId: string | null; listId: string | null }
  | { kind: "video"; url: string };

const YOUTUBE_HOSTS = new Set([
  "youtube.com", "www.youtube.com", "m.youtube.com", "music.youtube.com",
  "youtube-nocookie.com", "www.youtube-nocookie.com",
]);
const YOUTU_BE = "youtu.be";
/** Path prefixes whose next segment is the video id: /embed/ID, /shorts/ID, /live/ID, /v/ID. */
const ID_PATHS = ["embed", "shorts", "live", "v"];
/** A YouTube video id: exactly 11 of A-Z a-z 0-9 _ -. Matches "dQw4w9WgXcQ"; rejects "dQw4w9WgXc" (10) and "dQw4w9WgXc!". */
const VIDEO_ID = /^[\w-]{11}$/;
/** A YouTube playlist id: 10 or more of A-Z a-z 0-9 _ -. Matches "PLrAXtmErZgOeiKm4sgNOknGvNjby9efdf"; rejects "PL12" and "PL 1234567". */
const LIST_ID = /^[\w-]{10,}$/;
/** Starts with a scheme such as "https://". Matches "http://a.com/v.mp4"; rejects "youtu.be/abc" (gets https:// added). */
const HAS_SCHEME = /^[a-z][\w+.-]*:\/\//i;

function youtubeIds(u: URL): { videoId: string | null; listId: string | null } | null {
  const host = u.hostname.toLowerCase();
  const list = u.searchParams.get("list");
  const listId = list && LIST_ID.test(list) ? list : null;
  const [first, second] = u.pathname.split("/").filter(Boolean);
  let candidate: string | null | undefined = null;
  if (host === YOUTU_BE) candidate = first;
  else if (YOUTUBE_HOSTS.has(host)) {
    if (first === "watch") candidate = u.searchParams.get("v");
    else if (first && ID_PATHS.includes(first) && second !== "videoseries") candidate = second;
    else if (first !== "playlist") return null;
  } else return null;
  const videoId = candidate && VIDEO_ID.test(candidate) ? candidate : null;
  if (!videoId && !listId) return null;
  return { videoId, listId };
}

/**
 * What the manager typed, as a link the station can play, or null when it is
 * neither a YouTube video or playlist nor an http(s) address. Any other
 * http(s) address is taken as a video file; the station reports back if it
 * cannot play it.
 */
export function parseSharedLink(input: string): SharedLink | null {
  const text = input.trim();
  if (!text) return null;
  let u: URL;
  try {
    u = new URL(HAS_SCHEME.test(text) ? text : `https://${text}`);
  } catch {
    return null;
  }
  if (u.protocol !== "https:" && u.protocol !== "http:") return null;
  const yt = youtubeIds(u);
  if (yt) return { kind: "youtube", url: u.toString(), ...yt };
  if (YOUTUBE_HOSTS.has(u.hostname.toLowerCase()) || u.hostname.toLowerCase() === YOUTU_BE) return null;
  return { kind: "video", url: u.toString() };
}

/** Same link, same share: used to tell a new link from a re-send of the current one. */
export function sharedLinkKey(link: SharedLink): string {
  return link.kind === "youtube" ? `yt:${link.videoId ?? ""}:${link.listId ?? ""}` : `video:${link.url}`;
}

/** A short human label: "YouTube video", "YouTube playlist" or the file's host. */
export function sharedLinkLabel(link: SharedLink): string {
  if (link.kind === "video") {
    try { return new URL(link.url).hostname; } catch { return "Video link"; }
  }
  return link.listId ? "YouTube playlist" : "YouTube video";
}

/**
 * The embed address the station loads. Loops until the manager stops the share,
 * like a screen share. enablejsapi lets the station set the volume and hear
 * about errors over postMessage, without loading YouTube's script.
 */
export function youtubeEmbedUrl(link: Extract<SharedLink, { kind: "youtube" }>, origin: string): string {
  const params = new URLSearchParams({
    autoplay: "1",
    playsinline: "1",
    controls: "0",
    rel: "0",
    loop: "1",
    enablejsapi: "1",
    origin,
  });
  if (link.listId) params.set("list", link.listId);
  // A single video only loops when it is also its own one-item playlist.
  else if (link.videoId) params.set("playlist", link.videoId);
  const path = link.videoId ?? "videoseries";
  return `${YOUTUBE_EMBED_ORIGIN}/embed/${path}?${params.toString()}`;
}

/**
 * youtube.com rather than youtube-nocookie.com: if someone signs in to YouTube
 * once in the station's browser, the embed then plays as that account, which
 * is what clears YouTube's "Sign in to confirm you're not a bot" check.
 */
export const YOUTUBE_EMBED_ORIGIN = "https://www.youtube.com";

/* ── Data-channel messages ─────────────────────────────────────────────────── */

/** Manager → station: play this link (re-sent as a heartbeat), or stop (link null). */
export interface LinkShareMsg {
  type: "link-share";
  link: SharedLink | null;
}

/** Station → manager: the link started, or could not be played. */
export interface LinkShareStatusMsg {
  type: "link-share-status";
  key: string;
  state: "playing" | "failed";
  reason?: string;
}

/** The manager re-sends the link this often while sharing. */
export const LINK_HEARTBEAT_MS = 20_000;
/** The station drops a link it has not heard about for this long (manager gone or stuck). */
export const LINK_EXPIRY_MS = 65_000;
/** The manager gives up when the station has not confirmed within this long (old page, offline). */
export const LINK_START_TIMEOUT_MS = 20_000;
/**
 * The station reports a YouTube link that has not started playing by then as
 * failed, with the likely reason: YouTube's sign-in (bot) check shows no error
 * event, the player just never plays. Shorter than LINK_START_TIMEOUT_MS so the
 * manager gets the reason rather than a bare "did not start".
 */
export const YOUTUBE_STALL_MS = 15_000;
