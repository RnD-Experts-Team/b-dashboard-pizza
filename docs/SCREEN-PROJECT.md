# Screen Project — Developer Guide

This document explains the end-to-end architecture of the Screen Project feature: how stations are fetched, how LiveKit rooms are joined, how video/audio is rendered, and what every file does.

---

## Table of Contents

1. [Feature Overview](#1-feature-overview)
2. [Architecture Diagram](#2-architecture-diagram)
3. [Environment Variables](#3-environment-variables)
4. [Content Security Policy](#4-content-security-policy)
5. [API Types](#5-api-types)
6. [Next.js Proxy Routes](#6-nextjs-proxy-routes)
7. [Client Service](#7-client-service)
8. [Data Hook — `useScreenProject`](#8-data-hook--usescreenproject)
9. [Components](#9-components)
   - [ScreenProjectView](#screenprojectview)
   - [StationsDialog](#stationsdialog)
   - [ScreenTile](#screentile)
   - [ScreenTileInner](#screentileinner)
   - [ScreenProjectPiPOverlay](#screenprojectpipoverlay)
10. [LiveKit Integration Deep-Dive](#10-livekit-integration-deep-dive)
11. [State Management](#11-state-management)
12. [Known Issues & Fixes Applied](#12-known-issues--fixes-applied)
13. [File Map](#13-file-map)
14. [Addendum: Media Library & Drive Thru (2026-08-04)](#14-addendum-media-library--drive-thru-2026-08-04)
15. [Drive Thru Station Mic Noise Filter (2026-10-07)](#15-drive-thru-station-mic-noise-filter-2026-10-07)
16. [Usage Monitoring (2026-10-14)](#16-usage-monitoring-2026-10-14)
17. [Station witness and anti-cheat (2026-12-02)](#17-station-witness-and-anti-cheat-2026-12-02)
18. [Drive-thru permission and timed visits (2026-12-08)](#18-drive-thru-permission-and-timed-visits-2026-12-08)

---

## 1. Feature Overview

The Screen Project page lets a **supervisor** watch live video feeds from multiple kitchen stations inside a store. Each station is a separate LiveKit room. The supervisor joins every room as a **subscriber-only** participant (no local camera/mic published) and renders the video tracks from the station devices side-by-side.

Key capabilities:

- View multiple station screens simultaneously (one main large view + side panel)
- Toggle audio/video per station
- Per-station volume slider (hover the Sound button on the main tile) — shows 0 when muted
- "Mute All / Unmute All" shortcut
- Animated swap when switching which station is in the main view
- **Cross-page draggable PiP overlay** — when the supervisor navigates away from the Screen Project page, a floating mini-player appears (top-right, draggable) showing the active station's live feed; includes mute, mic, camera, navigate-back, and close controls
- Manage stations: create and delete stations via the **Stations** dialog in the bottom bar
- Delete confirmation dialog to prevent accidental removal
- Automatic video quality: main tile requests `HIGH`, side tiles request `LOW` simulcast layers
- Loading, error, and empty-store states with retry

---

## 2. Architecture Diagram

```
Browser
  │
  ├─ useScreenProject() hook
  │     │
  │     ├─ GET  /api/screen-project/{storeId}/stations      (Next.js proxy)
  │     │         └─► GET  {SCREEN_PROJECT_BASE_URL}/{storeId}/stations
  │     │
  │     └─ POST /api/screen-project/{storeId}/tokens        (Next.js proxy)
  │               └─► POST {SCREEN_PROJECT_BASE_URL}/{storeId}/tokens/supervisor
  │
  ├─ StationsDialog (bottom bar button)
  │     ├─ POST /api/screen-project/{storeId}/stations      (create station)
  │     │         └─► POST {SCREEN_PROJECT_BASE_URL}/{storeId}/stations
  │     └─ DELETE /api/screen-project/{storeId}/stations/{id}  (delete station)
  │               └─► DELETE {SCREEN_PROJECT_BASE_URL}/{storeId}/stations/{id}
  │
  ├─ ScreenProjectView
  │     └─ <ScreenTile> × N   (one per station)
  │           ├─ onLiveChange → liveRoomsRef (Set<room_name>)
  │           └─ <LiveKitRoom serverUrl token>
  │                 └─ <ScreenTileInner>
  │                       ├─ useTracks()  ←── LiveKit WebSocket (wss://screens.lcportal.cloud)
  │                       ├─ setVideoQuality(HIGH|LOW) on RemoteTrackPublication
  │                       ├─ reports isLive changes via onLiveChange prop
  │                       ├─ <VideoTrack>
  │                       └─ <AudioTrack>
  │
  ├─ AppShell (all layout variants)
  │     └─ <ScreenProjectPiPOverlay />   (always mounted, hidden when not active)
  │           ├─ reads useScreenProjectPiPStore
  │           ├─ framer-motion drag (offset persisted to localStorage)
  │           └─ <ScreenTile viewerOnly> (single station, VideoQuality.LOW)
  │
  ├─ useScreenProjectPiPStore (Zustand + persist)
  │     ├─ activeStation, isVisible
  │     ├─ isMuted, isMicEnabled, isCamEnabled
  │     └─ position (persisted), videoQuality
  │
  └─ LiveKit Cloud
        └─ wss://screens.lcportal.cloud  (signal + media)
```

---

## 3. Environment Variables

Defined in `.env.local`:

| Variable | Purpose |
|---|---|
| `NEXT_PUBLIC_SCREEN_PROJECT_BASE_URL` | Base URL for the Screen Project REST API. Used by proxy routes (server-side) and by the service file (falls through to the proxy anyway). Currently points to the **testing** environment: `https://controltesting.screens.lcportal.cloud/api`. Change to `https://control.screens.lcportal.cloud/api` for production. |
| `SCREEN_PROJECT_LIVEKIT_DOMAIN` | HTTPS origin of the LiveKit server that the CSP allows, e.g. `https://screens.lcportal.cloud` (testing: `https://screenstesting.lcportal.cloud`). Server-only, read by `next.config.ts`. Falls back to `https://screens.lcportal.cloud` if unset. |
| `SCREEN_PROJECT_LIVEKIT_WSS` | WebSocket origin of the same LiveKit server, e.g. `wss://screens.lcportal.cloud` (testing: `wss://screenstesting.lcportal.cloud`). Server-only. Falls back to `wss://screens.lcportal.cloud` if unset. Keep it on the same host as `SCREEN_PROJECT_LIVEKIT_DOMAIN`. |

The LiveKit server URL the app actually **connects** to is not configured here — it is returned dynamically by the `POST /tokens/supervisor` endpoint in the `server_url` field and passed directly to `<LiveKitRoom serverUrl={...}>`. The two `SCREEN_PROJECT_LIVEKIT_*` variables only control what the CSP permits, so they **must match the host in that `server_url`** — see section 4.

> **Note:** The proxy routes (`app/api/`) read `process.env.SCREEN_PROJECT_BASE_URL` (server-only) falling back to `NEXT_PUBLIC_SCREEN_PROJECT_BASE_URL`. Never expose a secret API key in a `NEXT_PUBLIC_` variable; the current API uses only the user's own auth Bearer token.

---

## 4. Content Security Policy

LiveKit connects via:
- **HTTPS** to `https://<livekit host>/rtc/v1/validate` (token validation)
- **WebSocket** to `wss://<livekit host>` (signalling & media)

Both origins must be listed in the CSP `connect-src` directive, otherwise the browser refuses the connection entirely. This is configured in `next.config.ts`:

```ts
// next.config.ts
const livekitDomain =
  process.env.SCREEN_PROJECT_LIVEKIT_DOMAIN || "https://screens.lcportal.cloud";
const livekitWss =
  process.env.SCREEN_PROJECT_LIVEKIT_WSS || "wss://screens.lcportal.cloud";

// connect-src includes:  ... ${livekitDomain} ${livekitWss}
```

The Screen Project REST API is **not** in `connect-src` — the browser only ever reaches it through the same-origin `/api` proxy routes, which `'self'` already covers.

**Switching to a testing LiveKit server:**
1. Open DevTools → Network, find the `tokens/supervisor` response from the backend you're using, and read the host in its `server_url`.
2. Set `SCREEN_PROJECT_LIVEKIT_DOMAIN` (`https://…`) and `SCREEN_PROJECT_LIVEKIT_WSS` (`wss://…`) to exactly that host. Pointing them anywhere else blocks the real connection.
3. Restart the dev server — CSP headers are computed when `next.config.ts` loads, not per request. Other environments need a rebuild/redeploy.

> **Symptom when missing or mismatched:** `Fetch API cannot load https://<host>/rtc/v1/validate ... Refused to connect because it violates the document's Content Security Policy.` Room state stays `disconnected`, all tracks return empty.

`script-src` also carries `'wasm-unsafe-eval'` for the drive-thru mic noise filter's WebAssembly (see [section 15](#15-drive-thru-station-mic-noise-filter-2026-10-07)).

The station page (`/:locale/station/:path*`) gets its own copy of the policy (`contentSecurityPolicy(true)` in `next.config.ts`, a second `headers()` entry that replaces the first for those paths): `connect-src` adds `http://127.0.0.1:47613`, the station kit's local facts listener (§17), and `upgrade-insecure-requests` is left out so that loopback address is never rewritten to `https://`. Every other page keeps the old policy.

---

## 5. API Types

**File:** `types/screen-project.types.ts`

### `Station`
Returned by `GET /{storeId}/stations`. Represents one physical station (kitchen screen) in a store.

```ts
interface Station {
  id: number;
  store_id: number;
  name: string;        // Human-readable display name, e.g. "Making"
  room_name: string;   // LiveKit room name, e.g. "03795-00001-Making"
  created_at: string;
  updated_at: string;
}
```

### `TokenEntry`
One element of the `tokens` array inside `SupervisorTokensResponse`.

```ts
interface TokenEntry {
  room: string;   // LiveKit room name — matches Station.room_name
  token: string;  // JWT to join this room as a supervisor
}
```

### `SupervisorTokensResponse`
Returned by `POST /{storeId}/tokens/supervisor`. Contains tokens for **all** rooms in the store and the LiveKit server URL.

```ts
interface SupervisorTokensResponse {
  server_url: string;            // wss/https LiveKit server, e.g. "https://screens.lcportal.cloud"
  storeId: string;               // Human-readable store code, e.g. "03795-00001"
  store_id: number;              // Numeric DB id
  identity: string;              // Identity string for the supervisor participant
  rooms: string[];               // List of room names
  tokens: TokenEntry[];          // One JWT per room
  permissions: ScreenProjectPermissions;
}
```

### `ScreenProjectPermissions`
Mirrors the LiveKit JWT `video` claims granted to the supervisor token.

```ts
interface ScreenProjectPermissions {
  room_admin: boolean;
  room_join: boolean;
  room_list: boolean;
  room_record: boolean;
  ingress_admin: boolean;
  can_subscribe: boolean;   // true — supervisor can receive tracks
  can_publish: boolean;     // true — but supervisor does NOT publish (audio/video=false)
  can_publish_data: boolean;
  can_update_own_metadata: boolean;
  can_subscribe_metrics: boolean;
}
```

---

## 6. Next.js Proxy Routes

All API calls go through Next.js App Router route handlers in `app/api/screen-project/`. This keeps the user's auth token server-side and avoids CORS issues.

### `GET /api/screen-project/[storeId]/stations`

**File:** `app/api/screen-project/[storeId]/stations/route.ts`

Proxies to: `GET {SCREEN_PROJECT_BASE_URL}/{storeId}/stations`

- Requires `Authorization: Bearer <token>` in the incoming request (checked by `requireAuthorization`).
- Forwards the same Authorization header to the upstream.
- Returns the upstream response body and status code directly.
- `Cache-Control: no-store` to prevent stale station lists.
- 15-second timeout with `AbortController`.

### `POST /api/screen-project/[storeId]/stations`

**File:** `app/api/screen-project/[storeId]/stations/route.ts` (same file, `POST` export)

Proxies to: `POST {SCREEN_PROJECT_BASE_URL}/{storeId}/stations`

Request body (JSON):
```ts
{ name: string; room_name: string }
```

- Parses and forwards the JSON body to the upstream.
- Returns the created `Station` object or an upstream error.
- 400 `VALIDATION_ERROR` if the request body is not valid JSON.

### `DELETE /api/screen-project/[storeId]/stations/[stationId]`

**File:** `app/api/screen-project/[storeId]/stations/[stationId]/route.ts`

Proxies to: `DELETE {SCREEN_PROJECT_BASE_URL}/{storeId}/stations/{stationId}`

- Handles 204 No Content responses by returning an empty 204 (no body).
- All other status codes are forwarded with their body.

### `POST /api/screen-project/[storeId]/tokens`

**File:** `app/api/screen-project/[storeId]/tokens/route.ts`

Proxies to: `POST {SCREEN_PROJECT_BASE_URL}/{storeId}/tokens/supervisor`

- Same auth check and header forwarding.
- No request body is sent to the upstream (supervisor tokens require no body).
- Response contains `server_url` + JWT per room.

All routes use the shared auth helpers from `app/api/_lib/auth.ts`:
- `requireAuthorization(request)` — returns a 401 if no Bearer token
- `getAuthorizationHeader(request)` — extracts the raw header value
- `errorResponse(code, message, status)` — returns a standard error JSON

---

## 7. Client Service

**File:** `lib/api/services/screen-project.service.ts`

Thin Axios wrapper used by the `useScreenProject` hook and `StationsDialog`. Reads the user's JWT from `localStorage` (the Zustand `persist` store writes it under `"auth-token"` → `state.token`) and attaches it as `Authorization: Bearer`.

```ts
export const screenProjectService = {
  // Data fetching (used by useScreenProject hook)
  async getStations(storeId: string, signal?: AbortSignal): Promise<Station[]>
  async getSupervisorTokens(storeId: string, signal?: AbortSignal): Promise<SupervisorTokensResponse>

  // Station management (used by StationsDialog)
  async createStation(storeId: string, body: { name: string; room_name: string }): Promise<Station>
  async deleteStation(storeId: string, stationId: number): Promise<void>
}
```

All methods call the local Next.js proxy routes (`/api/screen-project/{storeId}/...`), never the upstream API directly.

> **Auth token shape:** `localStorage.getItem("auth-token")` → `JSON.parse(raw)?.state?.token`

> **Error handling:** `createStation` and `deleteStation` do not catch errors themselves — the caller (`StationsDialog`) handles them. Cancelled requests (`axios.isCancel`) are silently ignored in the dialog.

---

## 8. Data Hook — `useScreenProject`

**File:** `lib/hooks/use-screen-project.ts`

This hook is the single source of truth for station and token data.

### What it does

1. Reads `selectedStore.storeId` from the `useSelectedStoreStore` Zustand store (e.g. `"03795-00001"`).
2. When `storeId` changes (or `refetch()` is called), runs `Promise.all([getStations, getSupervisorTokens])` in a `useEffect`.
3. Uses an `AbortController` to cancel in-flight requests on unmount or store change.
4. Builds a `tokenMap: Record<string, string>` keyed by `room_name` from `supervisorData.tokens`.

### Return value

```ts
{
  stations: Station[];                // Ordered list of stations for this store
  serverUrl: string;                  // LiveKit server URL (from token response)
  tokenMap: Record<string, string>;   // room_name → JWT
  isLoading: boolean;
  error: string | null;
  refetch: () => void;                // Increments fetchKey to re-trigger the effect
}
```

### When no store is selected

`storeId` is `null` → the effect immediately clears state and returns early. The page shows "No stations found. Select a store to view screens."

---

## 9. Components

### ScreenProjectView

**File:** `components/screen-project/screen-project-view.tsx`

The top-level page component. Manages all layout and per-screen state.

#### Layout

```
┌─────────────────────────────────────────────────────────┐
│  Main screen (flex-1)          │  Side panel (w-44)     │
│  ┌──────────────────────────┐  │  ┌────────────────────┐│
│  │ <ScreenTile isMain       │  │  │ <ScreenTile> ×(N-1)││
│  │   videoQuality=HIGH>     │  │  │  videoQuality=LOW  ││
│  │  [PiP self-view dragg.]  │  │  └────────────────────┘│
│  └──────────────────────────┘  │                        │
├────────────────────────────────────────────────────────┤
│ [Stations]  [Mic] [Cam] [Show Me]          [Mute All]  │
└────────────────────────────────────────────────────────┘
```

On mobile (< `lg`), the side panel is a horizontal scroll strip below the main view.

#### State

| State | Type | Description |
|---|---|---|
| `mainId` | `string` | `room_name` of the station displayed in the main slot |
| `screenStates` | `Record<string, ScreenState>` | Per-station `{ audioEnabled, videoEnabled, volume }` |
| `myMicMuted` | `boolean` | Whether the supervisor's own mic is muted (UI only, not published) |
| `myVideoOff` | `boolean` | Whether the supervisor's own cam is off (UI only, not published) |
| `myCamVisible` | `boolean` | Whether the PiP self-view overlay is shown |

#### Station initialisation

When `stations` loads/changes, a `useEffect`:
- Sets `mainId` to the first station's `room_name` (preserves existing `mainId` if the station still exists).
- Creates `screenStates` entries for every station, preserving existing per-screen state for known rooms and defaulting new ones to `{ audioEnabled: i === 0, videoEnabled: true, volume: 1 }`.

#### Swap animation

`<AnimatePresence mode="wait">` wraps the main tile with a `motion.div` keyed by `mainStation.room_name`. When `mainId` changes, the old tile fades/scales out and the new one fades/scales in.

#### PiP self-view

A `<motion.div drag dragConstraints={mainRef}>` anchored inside the main screen area. Visibility is animated (`opacity`/`scale`). The actual local camera preview uses `getUserMedia` and is rendered in a mirrored `<video>` element — it is **not** published to any LiveKit room.

#### PiP handoff on route leave

`ScreenProjectView` integrates with `useScreenProjectPiPStore` to hand off the active station to the global PiP overlay when the supervisor navigates away.

On **mount**, `closePiP()` is called — the full-page view supersedes any existing PiP.

On **unmount** (route leave), the component:
1. Reads `liveRoomsRef.current` (the `Set<string>` maintained by `onLiveChange` callbacks).
2. Chooses a station to hand off — **main station first** if it's live, otherwise the first live station in the list.
3. If no station is live, PiP is **not** activated.
4. Calls `activatePiP({ roomName, name, token, serverUrl, storeId })` with the chosen station.

```ts
const liveSet = liveRoomsRef.current;
const pipRoomName = liveSet.has(mainId)
  ? mainId
  : stations.find((s) => liveSet.has(s.room_name))?.room_name ?? null;
if (!pipRoomName) return; // nothing live — skip PiP
```

`pipHandoffRef` (a plain `useRef`) is kept up-to-date on every render so the cleanup closure always sees the latest `mainId`, `stations`, `tokenMap`, `serverUrl`, and `storeId` without adding them as effect dependencies.

#### Bottom bar — Stations button

The bottom control bar contains a **Stations** button (left side) that opens `<StationsDialog>`. It receives:
- `storeId` — from `useSelectedStoreStore`
- `stations` — the current list from `useScreenProject`
- `onRefetch` — the hook's `refetch()` callback, called after create/delete so the list refreshes automatically

---

### StationsDialog

**File:** `components/screen-project/stations-dialog.tsx`

A shadcn `Dialog` that lets the supervisor manage stations for the selected store.

#### Station list

Displays all current stations in a `ScrollArea` (max height 240 px). Each row shows the station name, room name, and a delete button. Clicking delete opens an `AlertDialog` confirmation:

> **"Delete station?"** — *`{name}` will be permanently deleted. This cannot be undone.*

Confirming fires `screenProjectService.deleteStation(storeId, station.id)` then calls `onRefetch()`. The `AlertDialog` is rendered as a sibling outside the `Dialog` (inside a `<>` fragment) to avoid Radix portal z-index stacking issues.

#### Create form

A simple form below a `Separator`. Fields:

| Field | Upstream key | Example |
|---|---|---|
| Name | `name` | `"Drive-Through"` |
| Room Name | `room_name` | `"03795-00001-drive-through"` |

On submit fires `screenProjectService.createStation(storeId, { name, room_name })` then calls `onRefetch()` and clears the fields.

#### Error handling

- Non-cancelled errors surface inline as a red `Alert` below the relevant section (separate alerts for delete errors and create errors).
- Cancelled requests (`axios.isCancel`) are silently ignored.
- While an operation is in-flight the relevant button shows a `Loader2` spinner and is disabled.

---

### ScreenTile

**File:** `components/screen-project/screen-tile.tsx` — exported component

The public-facing component. Its only job is to:

1. Guard against missing `token` or `serverUrl` — shows a spinner placeholder if either is absent.
2. Render a `<LiveKitRoom>` with the correct server URL and JWT token.
3. Render `<ScreenTileInner>` inside the room context.

```tsx
<LiveKitRoom
  serverUrl={serverUrl}   // e.g. "https://screens.lcportal.cloud"
  token={token}           // JWT for this specific room
  connect                 // auto-connect on mount
  audio={false}           // supervisor does NOT publish audio
  video={false}           // supervisor does NOT publish video
  style={{ display: "contents" }}
>
  <ScreenTileInner ... />
</LiveKitRoom>
```

`audio={false}` and `video={false}` are critical — they prevent the browser from requesting microphone/camera permissions and from publishing a local track to the station's room.

`style={{ display: "contents" }}` makes the `<LiveKitRoom>` wrapper invisible to the layout (it renders no box of its own).

#### `videoQuality` prop

```ts
videoQuality?: VideoQuality  // default: VideoQuality.HIGH
```

Passed from `ScreenProjectView` as `HIGH` for the main tile and `LOW` for side tiles. Forwarded into `ScreenTileInner` which calls `RemoteTrackPublication.setVideoQuality(videoQuality)` whenever the subscribed video track or quality value changes. This requests the appropriate simulcast layer from the LiveKit server.

> **Note:** Quality hints only take effect when the publishing station encodes multiple simulcast layers. If the station publishes a single track, the server ignores the hint and delivers what is available.

#### `onLiveChange` prop

```ts
onLiveChange?: (isLive: boolean) => void
```

Called by `ScreenTileInner` (via a `useEffect`) whenever the tile's live status changes. A tile is considered **live** when `connectionState === ConnectionState.Connected && !!videoTrack`. `ScreenProjectView` uses this to maintain `liveRoomsRef` (a `Set<string>` of currently-live `room_name`s) so the PiP handoff logic can guard against activating PiP for stations that are not actually streaming.

---

### ScreenTileInner

**File:** `components/screen-project/screen-tile.tsx` — private component

Rendered **inside** the `<LiveKitRoom>` context, so it can call LiveKit hooks.

#### Track subscription

```ts
const allTracks = useTracks([
  Track.Source.ScreenShare,
  Track.Source.Camera,
  Track.Source.Microphone,
  Track.Source.ScreenShareAudio,
]);
```

`useTracks` with a plain `Track.Source[]` array returns `TrackReference[]` directly (no placeholders). LiveKit auto-subscribes the supervisor to all published tracks in the room.

#### Video rendering

The first non-local `Camera` or `ScreenShare` track found in `allTracks` is rendered as:

```tsx
<VideoTrack
  trackRef={videoTrack}
  className="absolute inset-0 h-full w-full object-cover"
/>
```

> **Camera first:** Real stations publish `Track.Source.Camera`. `ScreenShare` is retained as a fallback.

If no video track is found, a placeholder shows either a spinning loader (while `room.state === "connecting"`) or a `VideoOff` icon with the station name.

#### Audio rendering

All non-local `Microphone` and `ScreenShareAudio` tracks are rendered as hidden `<AudioTrack>` components:

```tsx
<AudioTrack
  key={t.publication.trackSid}
  trackRef={t}
  muted={!isAudioEnabled}
  volume={volume}
/>
```

`muted` and `volume` are controlled by the per-station state in `ScreenProjectView`.

#### Controls overlay

Overlaid at the bottom of each tile via `absolute` positioning:

- **Main tile:** "Sound" text button + vertical volume slider popup + "Video" text button
- **Side tiles:** Icon-only mute and video buttons

**Volume popup UX:** The popup uses `useState(volOpen)` + `useRef(closeTimerRef)` with a 150 ms close delay. Both the trigger button and the popup itself have `onMouseEnter`/`onMouseLeave` handlers so the mouse can travel across the gap without the popup closing. An 8 px invisible `pb-2` padding below the popup physically bridges the gap. The slider value is `isAudioEnabled ? Math.round(volume * 100) : 0` — displaying 0 when muted while preserving the underlying volume so unmuting restores the previous level.

#### Video quality effect

```ts
useEffect(() => {
  if (!videoTrack) return;
  const pub = videoTrack.publication;
  if (pub instanceof RemoteTrackPublication) {
    pub.setVideoQuality(videoQuality);
  }
}, [videoTrack, videoQuality]);
```

Called whenever the subscribed track changes or the quality prop changes (e.g. when a side tile is swapped into the main slot).

---

### ScreenProjectPiPOverlay

**File:** `components/screen-project/screen-project-pip-overlay.tsx`

A global floating mini-player that persists across all routes. Mounted once in every `AppShell` layout variant and reads from `useScreenProjectPiPStore`. It is invisible (`return null`) when `activeStation` is `null` or `isVisible` is `false`.

#### Positioning & dragging

- Default anchor: CSS `fixed top-4 right-4` (top-right corner, 16 px inset).
- Dragging is implemented with `framer-motion` `motion.div` using `useMotionValue` for `x`/`y` offsets from the anchor.
- `dragMomentum={false}` and `dragElastic={0.05}` keep motion precise.
- On drag end, the offset is written back to the store via `setPosition()` and persisted to `localStorage` so the position survives page reloads.

#### Layout

```
┌──────────────────────────────┐
│  <ScreenTile viewerOnly      │  16:9 video area (w-72)
│    VideoQuality.LOW>         │
├──────────────────────────────┤
│ [Station name]  [🔇][🎤][📷][↗][✕] │  controls bar
└──────────────────────────────┘
```

Controls (left to right in the button cluster):

| Button | Icon | Behaviour |
|---|---|---|
| Mute toggle | `Volume2` / `VolumeX` | Toggles `isMuted`; sets `isAudioEnabled` and `volume` on `ScreenTile` |
| Mic toggle | `Mic` / `MicOff` | Toggles `isMicEnabled`; red highlight when active; wires to `myMicEnabled` on `ScreenTile` |
| Camera toggle | `Video` / `VideoOff` | Toggles `isCamEnabled`; red highlight when active; wires to `myCamEnabled` on `ScreenTile` |
| Go to Screen Project | `ExternalLink` | Navigates to `/{locale}/dashboard/screen-project` |
| Close | `X` | Calls `closePiP()` — clears station, resets mic/cam |

#### Store switch guard

A `useEffect` watches `selectedStore?.storeId`. If it changes and no longer matches `activeStation.storeId`, `closePiP()` is called automatically — the PiP token is bound to a specific store and would be invalid in another room.

#### ScreenTile inside PiP

`ScreenTile` is rendered with `viewerOnly={true}` (hides the in-tile control bar), `VideoQuality.LOW`, and the mic/cam props wired to `isMicEnabled`/`isCamEnabled` from the store. The supervisor's mic and camera are only captured and published when the user explicitly enables them via the PiP controls.

---

## 10. LiveKit Integration Deep-Dive

### Token lifecycle

```
POST /api/screen-project/{storeId}/tokens
  → returns { server_url, tokens: [{ room, token }, ...] }

For each station:
  station.room_name is looked up in tokenMap
  → token passed to <LiveKitRoom token={...}>
```

Tokens are **supervisor tokens** with `canSubscribe: true, canPublish: true` (publish permission is granted but the component never exercises it via `audio={false} video={false}`).

### Connection flow per tile

1. `<LiveKitRoom connect token serverUrl>` mounts.
2. LiveKit client sends HTTPS request to `{serverUrl}/rtc/v1/validate?access_token={token}` to validate the JWT.
3. Establishes a WebSocket to `wss://screens.lcportal.cloud` for signalling.
4. Negotiates WebRTC peer connection and begins receiving ICE candidates from the station device.
5. Once connected, `room.state` transitions `disconnected → connecting → connected`.
6. Published tracks appear in `useTracks()`.

### Track sources

Real station devices publish `Track.Source.Camera` (confirmed via runtime debug logs). `Track.Source.ScreenShare` is retained as a fallback in `videoTrack.find()`. Microphone/ScreenShareAudio tracks are subscribed for audio playback.

### Monitoring the station controls

Three additions to the usage data (ScreensPizza `ScreenUsageReport`, mirrored in `lib/screen-usage/live-totals.ts`):

- **Control log.**
  - **What is recorded:** every remote change a manager makes to a station from the Screens page:
    - station mic or camera on / off;
    - camera, mic or speaker switched;
    - voice or media volume (logged where the slider comes to rest, after 1.5 s);
    - full screen;
    - monitor;
    - share started or stopped.
  - **How it travels:** `usageRecorder.control()` adds a zero-length `control` row, with `action` and `value`, to the usage journal. It goes out with the segments to the same `POST /{store}/usage/segments`, so it is journaled offline and retried like them, with no extra requests. The backend keeps these rows in `screen_control_events` (re-sends ignored), not in the segments table.
  - **Where it shows:** `GET /usage/timeline` returns them as `controls`. The manager sheet lists them under **Control log** for the chosen day.
- **Sharing time.** Each share is a `share` segment on the station's room, with state `screen`, `audio` or `link`, from the moment it really started until it stopped. It is reported per manager as `sharing`.
- **Station mic or camera switched off.**
  - **What the station records:** when a manager switches a station's mic or camera off, the station records `st_mic` / `st_camera` state `off` instead of nothing. It is not counted as unplugged, and appears in the Stations table as *Cam switched off* and *Mic switched off*.
  - **The counting rule:** present time while every station showing the manager had its camera or mic switched off is not counted as present (`present_controls_off`, shown as **Controls off** in the manager sheet). One station showing them with both on is enough.
  - **Voice volume:** a station whose voice volume is set to 0 already reports its speaker `silent`, so that talking already counts as unheard.

The daily aggregate (`screen_usage_daily`) and both CSV exports carry `present_controls_off` and `sharing`. Older ScreensPizza builds refuse the new kinds with a 422. The recorder then re-sends the batch without them, as it does for the flag kinds.

### Station monitor choice

The sliders panel has **Monitor**: *Monitor 1*, *Monitor 2* or *Both (same picture)* (`station/display-mode.ts`).

- **The command:** the manager sends `{type:"display-control", mode}`. It is sent only once chosen in that session, and again when the station rejoins. The station saves it in localStorage (`station-display-mode`) and reports it back in `station-state` (`displayMode`, `screens`).
- **The title marker:** the station page ends its window title with `[display=1|2|both]`, re-asserted every 10 s. The kiosk watchdog reads it and switches Windows to duplicate or extend. For 1 or 2 it places the station window and opens a media-only window (`/station/<key>?display=media`, `StationMediaWindow`) on the other monitor. See the kiosk README.
- **The media window:** it gets the station's idle media from the station page over `BroadcastChannel("station-display")`, with the bytes from the shared media cache. It never joins the call or calls the join API, and is always muted.
- **Monitor check:** once a choice is made, the station's monitor check (`station/monitor.ts`, `followCurrentMonitor`) follows a new monitor label instead of reading it as "the monitor is gone".

### Sharing without hearing it, and sharing a link

The share button's menu (pinned to the main station, like every share) has three ways to share:

- **Share screen / Share audio only.** With **Don't play it on my device** ticked (remembered per browser), the capture asks the browser for `suppressLocalAudioPlayback`, so a shared **browser tab** keeps playing on the station but goes silent on the manager's device. It only works for a tab in Chrome or Edge. A whole screen or window share sends the computer's own sound, which the browser cannot silence locally. LiveKit 2.18 ignores its own option of that name, so the constraint goes in through `audio`.
- **Play a link on the station.** This takes a YouTube video, a YouTube playlist (`playlist?list=`, or `watch?v=…&list=…`), or a direct video file link. Nothing is captured: the manager's tile sends the link over the data channel (topic `station-link-share`), and the station plays it full screen. YouTube plays through the `youtube.com` embed; anything else plays in a `<video>`. It loops until stopped.

Rules shared with a screen share:

- **Station:** the share is pinned to one station, can be moved to the main station, and is dropped when that station leaves the selection. It only shows on standard stations, and a real screen share wins.
- **Manager's camera:** it shows as the inset on the station.
- **Audio:** it plays at the station's Voice level and goes silent when the station is muted.

Link-share protocol (`link-share/shared-link.ts`):

- **Manager to station:** `{type:"link-share", link}`. The manager re-sends it every 20 s, and again when the station rejoins. `link: null` stops it.
- **Station to the sharing manager only:** `{type:"link-share-status", key, state:"playing"|"failed", reason}`. The manager's button shows "Starting…" until `playing`. On `failed` the share ends with a toast saying why, for example that the owner does not allow embedding. If nothing confirms within 20 s, the share ends as "did not start" (the station is offline or on an older page).
- **The station drops the link** when its manager stops it, leaves the room, or has not re-sent it for 65 s. A manager whose connection dropped also sends a stop once it is back.
- **Re-parsing:** the station parses the link again itself, so only YouTube or http(s) video addresses are ever loaded.
- **Playlists:** an unplayable video in a playlist that is already playing is skipped.
- **YouTube's sign-in (bot) check.** YouTube may refuse to play on a station with "Sign in to confirm you're not a bot", typically from a shared store IP with no signed-in account. It sends no error, so the station reports a YouTube link that has not played after 15 s as failed with that reason. Signing in to YouTube once in the station's browser profile usually clears the check for that station, which is why the embed is `youtube.com` and not `youtube-nocookie.com`.
- **CSP:** `frame-src` allows `https://www.youtube.com` and `media-src` allows `https:`.

### Station device controls (sliders button)

The manager controls a station's camera, mic, speaker and volumes over the LiveKit data channel. Data messages are not stored, so anyone not in the room when one is sent never gets it. To keep the controls always available:

- The station sends its device list (`station-state`) on connect, 1 s after anyone joins, when its own tracks or active devices change, when a device is plugged or unplugged, when asked (`station-state-request`), and every 30 s.
- A manager tile with no list asks for it: after 4 s, then 8, 16, 32 and every 60 s, starting over when someone joins. The list is dropped when the station leaves.
- Load guard: the station sends at most one list per second, however many requests, joins or changes come in at once. A station on an old page that never answers costs one small message a minute per open manager tile.
- The sliders button is always on a manager's tile. The volume sliders work without the list. Until the list arrives the panel says the station is not connected or that its devices are on the way. A kind with nothing plugged in shows "None plugged in".
- The manager's chosen devices and volumes are sent again whenever the station (re)joins.

### Why `display: contents` on LiveKitRoom

`<LiveKitRoom>` renders a `<div>` by default. Setting `style={{ display: "contents" }}` makes it a non-box so the tile's layout is driven entirely by `<ScreenTileInner>`'s root `<div>`.

---

## 11. State Management

### Store selection

`useSelectedStoreStore` (Zustand) provides `selectedStore.storeId`. This is the human-readable store code (e.g. `"03795-00001"`) used as a path parameter in all API calls.

### Per-screen A/V state

All `audioEnabled`, `videoEnabled`, `volume` state lives in `ScreenProjectView.screenStates` as a `Record<room_name, ScreenState>`. Callbacks are passed down as props to each `<ScreenTile>`.

### Cross-page PiP state — `useScreenProjectPiPStore`

**File:** `lib/store/screen-project-pip.store.ts`

Zustand store with `persist` middleware. Tracks the active PiP session and user preferences.

```ts
interface ScreenProjectPiPState {
  activeStation: PiPStation | null;  // null = no PiP active
  isVisible: boolean;
  isMuted: boolean;                  // remote station audio muted
  isMicEnabled: boolean;             // supervisor mic published into PiP room
  isCamEnabled: boolean;             // supervisor cam published into PiP room
  position: PiPPosition;             // drag offset from top-right anchor (persisted)
  videoQuality: VideoQuality;        // always LOW

  activatePiP(station: PiPStation): void;
  closePiP(): void;          // clears station, resets isMicEnabled + isCamEnabled
  toggleMute(): void;
  toggleMic(): void;
  toggleCam(): void;
  setPosition(pos: PiPPosition): void;
}
```

`PiPStation` shape:

```ts
interface PiPStation {
  roomName: string;    // LiveKit room name
  name: string;        // human-readable station name
  token: string;       // JWT (NOT persisted — expires)
  serverUrl: string;
  storeId: string;
}
```

**Persistence:** Only `position` and `isMuted` are written to `localStorage` via `partialize`. The JWT (`token`) is intentionally excluded because LiveKit tokens expire. `isMicEnabled` and `isCamEnabled` are also excluded — they reset to `false` on every session.

### Live-room tracking

`ScreenProjectView` maintains `liveRoomsRef` (`useRef<Set<string>>`). Each `<ScreenTile>` fires `onLiveChange(true/false)` via a `useEffect` in `ScreenTileInner` whenever its live status (`connected && !!videoTrack`) changes. The ref is used at unmount time to decide whether to activate PiP.

### No global state for LiveKit

Each `<LiveKitRoom>` is independent. There is no shared LiveKit state between tiles — each manages its own WebSocket connection and track subscriptions.

---

## 12. Known Issues & Fixes Applied

### CSP blocking LiveKit (fixed)

**Problem:** `Content Security Policy` blocked `https://screens.lcportal.cloud/rtc/v1/validate` and `wss://screens.lcportal.cloud`. Room state stayed `disconnected`, `useTracks` returned `[]`.

**Fix:** Added to `next.config.ts`:

```ts
const livekitDomain = "https://screens.lcportal.cloud";
const livekitWss    = "wss://screens.lcportal.cloud";
const screenProjectDomain = getApiDomain(screenProjectApiUrl);
// included in connect-src
```

**Note:** After changing `next.config.ts`, the dev server must be restarted — config changes are not hot-reloaded.

### TypeScript: `withPlaceholder` required (fixed)

When passing `TrackSourceWithOptions[]` to `useTracks`, `withPlaceholder` is required. Fixed by switching to the plain `Track.Source[]` overload which returns `TrackReference[]` directly.

### TypeScript: `TrackReferenceOrPlaceholder` not assignable to `TrackReference` (fixed)

`<VideoTrack>` and `<AudioTrack>` expect `TrackReference`. Fixed by using the plain-source `useTracks` overload (returns `TrackReference[]`) rather than the `withPlaceholder` variant.

### Volume popup closes when crossing gap (fixed)

**Problem:** The CSS `group-hover` approach had a physical gap between the Sound button and the popup panel. Moving the mouse across the gap caused the hover to leave the trigger element before entering the popup, collapsing it.

**Fix:** Replaced CSS hover with `useState(volOpen)` + `useRef(closeTimerRef)`. Both the button container and the popup have `onMouseEnter`/`onMouseLeave` handlers. A 150 ms close delay (`scheduleClose`) gives the mouse time to travel. An invisible `pb-2` padding below the popup bridges the gap so the pointer never leaves a hover region.

### Volume slider shows wrong value when muted (fixed)

**Problem:** The slider displayed the real volume (e.g. 80) even when the station was muted, giving a misleading visual.

**Fix:** `value={[isAudioEnabled ? Math.round(volume * 100) : 0]}`. The underlying volume is preserved so unmuting restores the previous level.

### Station management API (added)

- `POST /{storeId}/stations` — create a station with `name` + `room_name`
- `DELETE /{storeId}/stations/{stationId}` — delete a station by numeric ID

Both proxied through Next.js route handlers following the same pattern as the existing GET/POST routes.

### Video quality per tile (added)

Main tile requests `VideoQuality.HIGH`, side tiles request `VideoQuality.LOW` via `RemoteTrackPublication.setVideoQuality()`. This reduces bandwidth for the small side thumbnails while keeping the main view sharp.

### Cross-page PiP overlay (added)

When the supervisor navigates away from the Screen Project page, a draggable floating mini-player appears (top-right, `z-9999`, `fixed`) showing the active station's live feed. Features:

- **Live guard** — PiP only activates if at least one station is actually live (connected + video track present). Determined via `onLiveChange` callbacks collected in `liveRoomsRef`.
- **Main-station priority** — if the main station is live it takes the PiP slot; otherwise the first live station in the list is used.
- **Mic & camera controls** — the supervisor can optionally publish their microphone and/or camera into the PiP room using the Mic/Camera toggle buttons in the PiP controls bar (red highlight = active).
- **Draggable with persisted position** — framer-motion drag with `useMotionValue`; offset saved to `localStorage` via Zustand `persist`.
- **Store switch guard** — PiP auto-closes if the selected store changes (token would be stale).
- **Token not persisted** — `partialize` excludes the JWT from `localStorage` since LiveKit tokens expire.

### `onLiveChange` callback on ScreenTile (added)

`ScreenTileInner` now fires `onLiveChange(boolean)` whenever `isLive` (`connected && !!videoTrack`) changes. Used by `ScreenProjectView` to maintain `liveRoomsRef` and by the PiP handoff to guard against activating PiP for offline stations.

---

## 13. File Map

```
types/
  screen-project.types.ts                        API response shapes (Station, TokenEntry, SupervisorTokensResponse, ...)

app/api/screen-project/[storeId]/
  stations/route.ts                              GET proxy → upstream stations
                                                 POST proxy → create station
  stations/[stationId]/route.ts                  DELETE proxy → delete station by ID
  tokens/route.ts                                POST proxy → upstream tokens/supervisor

lib/api/services/
  screen-project.service.ts                      Axios wrapper — getStations(), getSupervisorTokens(),
                                                                  createStation(), deleteStation()

lib/hooks/
  use-screen-project.ts                          React hook — fetches stations + tokens, builds tokenMap

lib/store/
  screen-project-pip.store.ts                    Zustand + persist store for cross-page PiP state
                                                 (activeStation, isMuted, isMicEnabled, isCamEnabled,
                                                  position, activatePiP, closePiP, toggleMute/Mic/Cam)

lib/config/
  features.types.ts                              FEATURE_IDS includes "screenProjectPiP"
  features.config.ts                             screenProjectPiP feature flag (enabled by default,
                                                  NEXT_PUBLIC_FEATURE_SCREEN_PROJECT_PIP override)

components/screen-project/
  screen-project-view.tsx                        Full-page layout, per-screen state, swap animation, control bar
                                                 PiP handoff: liveRoomsRef + onLiveChange + live guard
  screen-tile.tsx                                LiveKitRoom wrapper + ScreenTileInner
                                                 onLiveChange prop: fires when isLive changes
                                                 videoQuality, viewerOnly, myMicEnabled, myCamEnabled props
  screen-project-pip-overlay.tsx                 Global cross-page draggable PiP mini-player
                                                 framer-motion drag, mic/cam/mute controls, store switch guard
  stations-dialog.tsx                            Station list + delete confirmation + create form
  index.ts                                       Re-exports ScreenProjectView, StationsDialog,
                                                            ScreenProjectPiPOverlay, ScreenTileProps

components/layout/
  app-shell.tsx                                  Mounts <ScreenProjectPiPOverlay /> in all 4 layout variants

next.config.ts                                   CSP connect-src includes LiveKit domains; Permissions-Policy
.env.local                                       NEXT_PUBLIC_SCREEN_PROJECT_BASE_URL
```

---

## 14. Addendum: Media Library & Drive Thru (2026-08-04)

Two additions since this doc's last substantive update (2026-05-13). Both extend the architecture above without changing it.

### Media Library (per-station image/video playlists)
New components under `components/screen-project/media-library/`: `media-grid.tsx`, `media-upload-dropzone.tsx`, `media-library-sheet.tsx`, `media-library-trigger.tsx`. Lets a supervisor manage the image/video playlist shown on a physical station's screen. Uses the existing `screen-project.service.ts` / `use-screen-project.ts` layer — no new hook or route files.

### Drive Thru (global hotline overlay)
`components/screen-project/drive-thru/**` is a global "hotline" overlay to one specific drive-thru-type station. Built entirely on Screen Project's existing service layer — it has **no dedicated hook, service, or route files of its own**. The only new artifact is `lib/store/drive-thru.store.ts` (Zustand + `persist`, partialized to `{ isMuted }` since LiveKit JWTs shouldn't persist, same convention as `screen-project-pip.store.ts`).

`DriveThruOverlay` is mounted globally in `components/layout/app-shell.tsx`; `DriveThruButton` (topbar indicator) is mounted in `components/layout/topbar.tsx`. See `CLAUDE.md`'s Core-zone carve-out note and `docs/DEVELOPER-GUIDE.md`'s Base Layout Components section for why that's a sanctioned exception rather than a Core-file violation.

No new ADR was written for either addition — both are conformant applications of the existing hook → service → route → external-API pattern, not new architectural decisions.

---

## 15. Drive Thru Station Mic Noise Filter (2026-10-07)

Cleans the customer's audio (wind, engines) on the **drive-thru station's** mic, before it is sent into the LiveKit room. It runs on drive-thru stations only (`station.type === "drive_through"` on the public page `/store/{n}/stations`). The manager controls it from the Drive Thru sheet. Code: `components/screen-project/drive-thru/mic/`.

### Audio chain (station browser, one 48 kHz `AudioContext`)

```
selected mic → high-pass ×2 (Wind cut) → AudioWorklet: RNNoise v0.2 + strength mix
             → gain (Mic boost) → limiter (DynamicsCompressor, -3 dB, ratio 20) → LiveKit
```

- It is a LiveKit `TrackProcessor` (`processor.ts`) attached to the station's published mic track, so it always processes **the mic selected on the station**. A mic switch goes through the processor's `restart`.
- **The processor sits after the browser's own processing.** LiveKit asks Chrome for echo cancellation, noise suppression and auto gain (all on by default), and the mic itself already runs AEC, noise cancel, AGC and a DNN. So the audio can be processed by the mic, then by Chrome, then by RNNoise. Stacked AGCs and denoisers can pump wind up and make voices sound robotic, which is why the three browser switches below exist: the manager can turn them off one by one and compare.
- Added latency is 30 ms: RNNoise works in 480-sample frames and has 2 frames of internal delay. The original signal is delayed by the same amount, so the Filter strength mix never echoes.
- **Noise filter off** is a passthrough inside the worklet. The processor stays attached, so Wind cut, Mic boost and the limiter still apply.
- **Fail-open.** If the worklet, the WebAssembly or the audio context fails, the station sends the raw mic and reports `failed` with the reason. It never goes silent.
  - Init failure: LiveKit keeps the raw track.
  - Mic-switch failure: falls back to a clone of the raw track.
  - Audio context dies, or the worklet reports an error: the processor calls `stopProcessor()` and hands the raw mic back.

### Settings (manager → station)

| Control | Field | Range | Default |
|---|---|---|---|
| Noise filter | `enabled` | on/off | on |
| Filter strength | `strength` | 0–1 | 1 |
| Wind cut | `windCutHz` | 0 (off) or 60–250 Hz | 80 |
| Mic boost | `boost` | 0.5–3 | 1 |
| Auto volume (browser AGC) | `autoGain` | on/off | on |
| Browser noise suppression | `noiseSuppression` | on/off | on |
| Browser echo cancel | `echoCancellation` | on/off | on |
| Show test panel on station | `testPanel` | on/off | on |

- **The station is the source of truth.** It saves the settings in `localStorage` (`drive-thru-mic-settings`), so they survive a reload with no manager connected.
- Every value from the network or storage goes through `sanitizeMicSettings` / `parseMicMessage` in `settings.ts`: strict types, clamped ranges, and a 200-character limit on text.
- **Auto volume, Browser noise suppression and Browser echo cancel are the "browser processing" group.** Changing any of them restarts the capture once with `restartTrack` (about a 1 s gap), keeping the full constraints and the exact current deviceId, so it stays on the same mic. The restart is skipped when the browser already reports those values. When noise suppression is off, `voiceIsolation` is set to false too.
- **Success is checked, not assumed.** After the restart the station reads `track.getSourceTrackSettings()` and compares it with what was asked. A match logs "✓ browser confirms"; a mismatch logs a warning, and the station stores what the browser really has. The manager panel then shows "⚠ The station kept …" instead of "✓ Applied", and the test box shows an amber "⚠ NOT fully applied". With no mic running, the values are saved into `room.options.audioCaptureDefaults` and apply when the mic starts. Changes are applied one at a time (a queue), and `ScreenTile` starts the room with the saved values so a reload needs no extra restart.
- **Echo cancel needs care:** with the speaker near the mic, turning it off lets the manager hear their own voice come back. The mic's own AEC only works if its red/black wires (echo reference +/−) are wired in parallel with the speaker line.

### Protocol — LiveKit data topic `drive-thru-mic` (reliable, `v: 1`)

| Message | Direction | Meaning |
|---|---|---|
| `hello` | manager → station | "Report your state" (sent on connect / when the station joins) |
| `set { seq, settings }` | manager → station | Apply these full settings |
| `state { seq \| null, settings, status, at }` | station → manager | Confirms `seq`, or reports spontaneously. The station also sends one every 2 s with mic levels. |

The manager panel shows "✓ Applied on the station at …" only when a `state` with the matching `seq` arrives **and** the station's settings equal what was sent, "⚠ The station kept …" when they differ (the browser refused, or the station page is an older version: reload it), and "⚠ Not confirmed" after 4 s. When two managers adjust at once, the last change wins.

Compatibility: `noiseSuppression` and `echoCancellation` were added later, so they are optional in `set` / `state` (missing means on) so an older open page isn't rejected, and `status.capture` (what the browser reports for the three flags) is optional too. The protocol version stays 1.

### Files

| File | Role |
|---|---|
| `public/rnnoise-v2/rnnoise.js` | Vendored, **unchanged** `@shiguredo/rnnoise-wasm@2025.1.5` `dist/rnnoise.js` (RNNoise v0.2, WebAssembly + model embedded, 4.8 MB). Apache-2.0, see `LICENSE.txt` next to it |
| `public/rnnoise-v2/rnnoise-worklet.js` | Hand-written AudioWorklet: framing, RNNoise, strength mix, ~1 s stats. Defines a stand-in `globalThis.WorkerGlobalScope` because the package refuses to start without `window`/`WorkerGlobalScope` |
| `mic/settings.ts` | Types, defaults, ranges, validation, protocol, formatting (pure) |
| `mic/processor.ts` | The LiveKit `TrackProcessor` (audio chain, live updates, fail-open) |
| `mic/use-station-mic.ts` | Station side: attach, apply `set`, report `state`, selected-mic check, logs |
| `mic/use-manager-mic.ts` | Manager side: send/receive over the topic |
| `mic/mic-control-panel.tsx` | Manager UI in the Drive Thru sheet (each control has an (i) explanation) |
| `mic/mic-test-panel.tsx` + `mic/log-store.ts` | **Test only** — station overlay with state, levels, what the browser reports for the three browser switches, and the log. The "Last change from manager" box stays fixed at the top; everything else scrolls |
| `mic/mic-test-guide.tsx` | **Test only** — manager-side "What to do now" box under the controls; its ticks follow what the station confirmed |

`ScreenTile` gains `driveThruMic` (station) and `onDriveThruMicApi` / `onDriveThruMicReport` (manager). With none of them set, other stations behave exactly as before.

### Console

- Station logs use the prefix `[drive-thru-mic]`, and the same lines appear in the test panel.
- Manager logs use the prefix `[drive-thru-mic:manager]`.

### Updating RNNoise

```bash
npm pack @shiguredo/rnnoise-wasm@<version>
```

Extract `package/dist/rnnoise.js` over `public/rnnoise-v2/rnnoise.js` unchanged, and update the version here. Then check on a production build (`next build && next start`) that the station's console shows the worklet ready with no CSP errors. Dev's `'unsafe-eval'` hides a missing `'wasm-unsafe-eval'`.

### Removing the test panel later

1. Delete `mic/mic-test-panel.tsx` and its one mount in `public-screen-view.tsx`, and `mic/mic-test-guide.tsx` with its one mount in `mic-control-panel.tsx`.
2. Drop the "Show test panel on station" row from `mic-control-panel.tsx`.
3. Leave `testPanel` in the settings type, or remove it. Stored values without it fall back to defaults either way.

The log store can stay, since it feeds the console.

---

## 16. Usage Monitoring (2026-10-14)

HQ can see how **managers** use Screen Project: time on it, present vs away, camera
covered, mic open/talking/dead, Talk to All, mini-player, favorite screens, the hours
they are around, and sessions cut by a duplicate LiveKit identity. Stations, observers
and the drive-thru hotline are not tracked.

**Why the browser reports it.** LiveKit can't tell managers apart (every manager at a
store shares the identity `supervisor:{storeId}`) and its webhooks don't report mute or
speaking, so the LiveKit server is untouched. The manager's browser records segments and
sends them to ScreensPizza, which takes the user from the token.

### Definitions

| Term | Meaning |
|---|---|
| On Screen Project | connected to at least one station (`session` segments, page or mini-player) |
| Present | a **face in front of the camera** (camera state `visible`). The camera decides; mouse/keyboard are ignored. Only a face the detector actually found counts (fail-closed since 2026-12-02, §17) |
| No face | camera on and uncovered, but nobody in front of it (`no_face`) |
| Not verified | camera on and uncovered, but the face check could not run (`unverified`): the detector failed to load, was still loading after 20 s, or gave no verdict for more than 20 s. **Never present** (§17) |
| Away | on Screen Project and not present: camera off, covered, no face or not verified |
| Camera covered | a 32×18 frame sampled every 3 s is very dark (mean luma < 20) or flat (stddev < 3) |
| Face detection | every 3 s, when not covered: Google MediaPipe BlazeFace (short range) on the manager's own camera track, in the browser, confidence ≥ 0.5. No image leaves the device. Loaded lazily the first time a camera is on (engine + model ≈ 3.7 MB compressed, served from `public/mediapipe/`, see its README). If it can't load, an uncovered camera is `unverified` (it was `visible` before 2026-12-02), and the load is tried again every 60 s |
| State changes | need two identical readings in a row, and are **back-dated** to the first reading that showed the new state |
| Dead mic | mic on but RMS ≈ -70 dBFS (no signal at all) for 20 s: muted at the device or covered — back-dated to when the silence began |
| Talking | LiveKit's own speaker detection: exact start/stop times from `ParticipantEvent.IsSpeakingChanged` (never sampled — background tabs throttle timers to once a minute) |
| Favorite screen | the station in the big main tile for the most time (the mini-player's station counts as main) |
| Kicked | session ended with `DisconnectReason.DUPLICATE_IDENTITY`: another login opened the same store |

### Flow

```
ScreenTile (usage prop) → UsageProbe (inside <LiveKitRoom>, read-only)
  → usageRecorder (lib/screen-usage/recorder.ts, module singleton, journal in localStorage)
  → POST /api/screen-project/{storeId}/usage/segments → ScreensPizza POST /{storeId}/usage/segments
```

- Segment kinds: `session`, `main`, `camera` (`visible`|`no_face`|`covered`|`unverified`), `mic` (`open`|`dead`), `talk_all`,
  and the flag kinds of §17: `tab` (`hidden`), `device` (`virtual`), `liveness` (`static`).
  A state change cuts the segment at the moment the new state began (`usageRecorder.transition`) and continues it from there.
- **Journal.** Every segment, with exact timestamps, is kept in a per-tab localStorage journal
  (`screen-usage:journal:<tab>`), saved within a second of each change and every 30 s ("last seen alive").
  Nothing between two pushes is lost: a journal left by a crashed/closed tab is **adopted** by the next page load,
  its open segments end at the moment they were last seen alive, and it is pushed.
- **Pushes** — the whole journal in one request per store:
  - every **5 minutes**;
  - **~1.5 s after a station disconnects** (a session segment closes: room drop, Exit session, leaving the page) —
    sibling tiles closing together go in the same push;
  - on `pagehide`: a real unload ends everything open at that moment, saves the journal, and pushes with
    `fetch(keepalive)` (sendBeacon can't send `Authorization`); what doesn't arrive is pushed by the next load.
  Switching tabs sends nothing. Load: N managers online ≈ N requests per 5 min, each also verifying the token with pizzasys.
- Open segments are pushed with `ended_at` = the push moment (what was observed so far); the server upserts on the
  browser-made ULID, so one segment is one row. Segments open longer than 6 h are split (no unbounded rows).
- Each push carries `sent_at` (the browser clock); ScreensPizza shifts the batch by the difference to server time
  when it exceeds 5 s, so a PC with a wrong clock records the right times.
- Talk to All publishes the mic into every room. Only the **main** tile records it, once, as `talk_all`.
  The other tiles skip their mic while it's held.
- Fail-safe: the probe never enables, mutes or publishes anything; every entry point swallows its errors.
  The journal is capped at 3000 segments; rows the server permanently rejects (4xx) are dropped instead of retried.
- `usage` is passed only by manager tiles (`screen-project-view.tsx`, page) and the mini-player
  (`screen-project-pip-overlay.tsx`, pip). Observer, station and drive-thru tiles don't pass it.

### Report

`/dashboard/screen-project/monitoring` (`components/screen-project/monitoring/*`) — built like Maintenance
Analytics and on its kit (`AnalyticsControls`, `KpiTile`, `AnalyticsCard`, `AnalyticsBarChart`, `ReportTable`,
`usePaged`/`Pager`):

- **Filters:** date presets / range (≤ 92 days, days in the viewer's clock), stores (multi-select of every store
  where the viewer passes the report rule — one refused store would refuse the whole request), managers (searchable
  multi-select, options = everyone seen in those stores and days).
- **KPIs:** managers (visits), connected time, present %, away, talking (% of mic time), kicked.
- **Charts:** presence by day (present/away stacked + talking line, one hours axis), weekday × hour heatmap
  (present/away), camera breakdown (face / no face / covered / off), mic breakdown (talking / silent / dead / off).
- **At a glance:** plain-language findings (most/least present, peak hour, top screen, never-watched screens, camera
  and mic trouble), each jumping to its section.
- **Managers table:** every number per manager, sortable + searchable + paged; a row opens a sheet with that
  manager's figures, favorite screen, camera breakdown and any day's **timeline** (lanes, kicks marked).
- **Most watched screens** (bar chart), **by store**, and **screens** (incl. never in the main tile).

Data: `useScreenUsageReport` → `screenUsageService.getReport` → `GET /api/screen-project/usage/report`
→ ScreensPizza `GET /usage/report?stores[]=&from&to&tz&users[]` (`ScreenUsageReport` service — aggregated
server-side, overlapping segments of a manager merged before summing, buckets in `tz`). The timeline:
`GET /usage/timeline?stores[]=&user_id&from&to` (raw segments, ≤ 2 days). Chart colours are in
`lib/screen-usage/format.ts` (`USAGE_COLORS`, validated for colour-blind separation and contrast in both themes).

Access: the report rules are `GET /usage/report` and `GET /usage/timeline`, `scoped` with `sources: query stores`,
`screens manager` (same permission as the observer view). Writing usage is `screens user` / `screens manager`,
scoped. Rules live in pizzasys `ScreensAuthRulesSeeder`.

How each number is measured is written on the page itself (`metric-definitions.tsx`: the collapsible
"How each number is calculated" card under the KPIs, and short notes under each chart and in the manager sheet).
The wording lives in i18n `screenMonitoring.how.*` and quotes the probe's real thresholds — change both together.

### Live debug panel

People who can read the report (the `GET /usage/report` rule at the selected store) get a **Live monitoring**
button — in the supervisor's bottom control bar (before the page-guide button) and in the observer header (next to
"Supervisor View") — that opens a panel on the right of the Screen Project view
(`components/screen-project/usage/usage-debug-panel.tsx`). Read-only, it shows in real time:

- **This tab, as the report will count it** — present gauge and every total (connected, present, no face, covered,
  camera off, away, mic open, talking, silent, dead mic, Talk to All, mini-player), computed by
  `lib/screen-usage/live-totals.ts` with the same rules as `ScreenUsageReport.php`, each with its rule.
- **What each screen measures now** — per tile: connected / main / speaking, the camera's brightness, contrast and
  face score against their thresholds, the face detector's status, a pending state change ("1 of 2 checks"), the mic
  level in dB and how long it has been silent against the 20 s dead-mic rule.
- **Saving** — countdown to the next push (or the post-disconnect push), the last push result, what's waiting in
  the journal, and a **Push now** button.
- **The data being saved** — the exact segment rows the next push sends (open rows end "now"), plus rows already
  saved from this page.

It reads `usageDebug` (in `recorder.ts`): `subscribe` / `snapshot()` / `setProbe()` (probes publish their readings) /
`pushNow()`. Observer mode records nothing; the panel says so.

Sidebar: when the user can open both Screen Project and the monitoring report, they are grouped under a
collapsible **Screen Project** entry (Screens + Screen Monitoring); with only one, it stays a flat link.

---

## 17. Station witness and anti-cheat (2026-12-02)

§16 measured managers from their own browser only, which left three ways to cheat:

- **Store staff** put another app on top of the station page and mute the speaker: the manager
  counts as present and talking although nobody in the store sees or hears them.
- **Staff** open the station link on a phone instead of the station PC.
- **Managers** fake presence: block the face detector, hold up a photo, use a virtual camera, or
  leave Screen Project in a background tab.

The fix has two halves. The **station becomes a witness**: it reports, straight to ScreensPizza,
whether its page is really shown and its speaker really audible, and it opens from a secret
per-station link bound to one device. The **manager probe fails closed** and records flags. The
report then says how much of the present and talking time actually reached the store.

### Station page and witness probe

**Page.** `/[locale]/station/[key]` (`components/screen-project/station/station-link-view.tsx`). The
station PC is a locked kiosk with no keyboard, mouse or touch (`ScreensPizza/kiosk/`), so the page has
no control that needs a click and recovers from everything by itself: join retries with back-off
(5 s to 60 s), a re-join 15 s after a duplicate-identity kick, a wake lock, and a reload every 24 h
when no manager is in the room. Since 2026-12-09 it also reloads after a deploy: it asks
`GET /api/build` (`app/api/build/route.ts`, the server's `.next/BUILD_ID`) every 10 minutes; the first
answer is the build it runs, and once another id shows up it reloads at the first moment no manager
is connected, or 60 minutes after it first saw that build, whatever happens in the room
(`lib/station-witness/build-reload.ts`). It also tells the station kit how many managers are connected
(`POST http://127.0.0.1:47613/page`, every 10 s and on change; `kit-link.ts`). The old password page (`/store/{n}/stations`) still exists until
`STATION_PASSWORD_LOGIN=false` is set on ScreensPizza; set it once every station runs from its link.

**Link and device.** The key in the URL is the station's secret. On first load the page makes a
64-hex device secret (`station-device-secret` in localStorage) and sends both to
`POST station-link/join`; the first device to do so is bound to the link. Answers: 200 with the
LiveKit session, 404 `unknown_link` ("This station link is not valid"), 423 `device_mismatch` ("This
link is registered to another device"), both retried every 60 s. The browser profile must be
persistent: an InPrivate or wiped profile loses the secret and the station refuses itself; fix with
"Allow a new device" in the Stations dialog.

**Witness.** `station-witness-probe.tsx`, mounted inside the tile's `<LiveKitRoom>` on standard
stations only, records segments through `lib/station-witness/recorder.ts` (same journal design as the
manager recorder) and pushes them to `POST station-link/witness` every 60 s, shortly after a change,
and on `pagehide`:

| Kind | States | How |
|---|---|---|
| `online` | none | connected to the room |
| `display` | `shown` / `hidden` | from facts only, see "Fact-based decisions" below (the old focus / 90 % coverage / monitor checks decide nothing any more) |
| `audio` | `heard` / `silent` | from facts only, below; only while the page plays a manager's microphone |
| `camera` | `ok` / `covered` / `missing` | same dark/flat test as the manager probe; `missing` = no live camera track for 10 s |
| `mic` | `missing` / `dead` | trouble only; `missing` = the browser can't open it or the kit has no capture endpoint; `dead` = the kit's capture meter exactly 0 for 120 s |
| `manager` | the manager's user id | open while a `supervisor:` participant is in the room; the id is the `user_id` attribute ScreensPizza puts in the supervisor token |
| `talk` | the manager's user id | per manager: their microphone audio arrives at speaking level (below) |
| `video` | the manager's user id | per manager: their camera frames arrive and are decoded (below) |

**Where it is stored.** There is no separate table. ScreensPizza files every station segment in
`screen_usage_segments` under the manager connected at that time: surface `station`, kinds
`st_online` (from `manager`), `st_display`, `st_audio`, `st_camera`, `st_mic`, with that manager's
`user_id`; `talk` and `video` become `st_talk` (state `speaking`) and `st_video` (state `receiving`)
under the user id in their state. A state segment that spans two managers becomes one row per manager; time with no
manager connected is not stored. The manager's own endpoint (`POST /{storeId}/usage/segments`)
accepts neither those kinds nor that surface and cannot extend a row that is not its sender's.

**What it changes in the numbers.** Everywhere (monitoring report, Boots on the Ground, the CSV
exports, the stored daily table, the report builder dataset): **Present** = a face on camera minus
the time the watched station reported its page hidden (`present_blocked`), and **Talking** =
speech minus the part said while the station's speaker was silent (`talking_unheard`). Time no
station reported on is left as it was, so stations still on the old page change nothing. The
exports and `screen_usage_daily` gained `present_blocked` and `talking_unheard`. The manager's own
Today view does not see station rows, so it can show more than the report.

### Fact-based decisions (2026-12-09)

Every number now comes from a measured fact; a missing fact never takes time away (no row, no
badge), only a proven fault does. The rules are pure functions in `lib/station-witness/decisions.ts`
(unit tested in `decisions.test.ts`, `npm test`), used by `station-witness-probe.tsx` for the journal,
the live badges and the `?debug=1` overlay alike.

**Kit facts.** The station kit's watchdog (ScreensPizza `kiosk/`) serves
`GET http://127.0.0.1:47613/facts` on the station PC: the station window in front / full screen, the
monitor count, the display on or off, every active speaker endpoint (name, default, muted, level
0–100, meter peak over 2 s) and the default microphone (present, muted, peak, seconds at exactly 0).
`kit-link.ts` reads it every second (every 5 s after 10 failures in a row: an older kit has no
listener); facts count only when under 5 s old (`lib/station-witness/kit-facts.ts`). No listener,
blocked, or stale: "no kit facts", and the call is never affected. Chrome / Edge Local Network
Access: the page only calls 127.0.0.1 when `navigator.permissions` says `loopback-network` /
`local-network-access` is already granted (the kit's installer sets
`LocalNetworkAccessAllowedForUrls`) or the browser has no such permission; otherwise it never asks,
so a PC with an older kit never shows a permission prompt nobody could click.

| Decision | With kit facts | Without kit facts |
|---|---|---|
| display | `hidden` unless in front AND full screen AND at least one monitor AND the display not off (`displayOn` unknown counts as on); reason `unfocused` / `windowed` / `no_monitor` / `display_off` | `hidden` (`tab_hidden`) only while `document.visibilityState === "hidden"`, else no row |
| audio (only while a manager's mic plays) | `silent` when the page has Sound off, the page level < 30 %, the output endpoint (the default one, or the one named like the page's chosen output) is missing or muted, its level < 30, page level × endpoint level < 30 %, or its meter read 0 for 10 s of talking (added up across bursts, reset only by the meter above 0 while talking; the row is back-dated to the first such moment); else `heard` | `silent` on the page's own Sound off / level < 30 %, else no row |
| mic | `missing` (kit `present: false`, or the browser can't open it), `dead` (kit `zeroFor` ≥ 120 s, back-dated) | only `missing` |
| camera | unchanged | unchanged |

The 30 % lives in one constant, `MIN_AUDIBLE_LEVEL = 0.3` (backend: `SCREENS_MIN_VOLUME`).

**Report rules from `SCREENS_FACTS_FROM`** (ScreensPizza `ScreenUsageReport`; earlier days keep the
rules below): present = a face on camera (with the hold) while connected to the main-tile station,
minus every interval that station proved bad (`st_display` hidden, or `st_online` for this manager
without `st_video` receiving) and minus controls-off; talking = per station `st_talk` minus
`st_audio` silent, the manager's own LiveKit speaking where the station sent nothing for them, union
over stations. The "unconfirmed" and acoustic "unheard" deductions below are gone from the new
rules; `present_blocked` / `talking_unheard` keep their names, now meaning "taken away by a proven
station fault".

**Talk and video per manager** (`station/manager-media.ts`). For every `supervisor:` participant with
a `user_id`: every 100 ms the station's `RTCRtpReceiver` of that manager's **microphone** track
(screen-share audio is another track and never counts) gives its inbound-rtp audio stats; level =
√(Δ`totalAudioEnergy` / Δ`totalSamplesDuration`) over the sample, fresh while `totalSamplesReceived`
grows; a sample is voiced at a fresh level ≥ 0.01 (−40 dBFS; an unknown level is never voiced and never 0). LiveKit does
not forward the ssrc-audio-level extension to subscribers, so `getSynchronizationSources()` has no
`audioLevel` at the station (found on a real LiveKit 1.13 call). Since 2026-12-11 (contract 2 §A, was
"a 300 ms unbroken run at ≥ 0.02") a stretch opens when 3 of the last 5 samples are voiced, back-dated
to the first voiced one in that window; unvoiced samples inside it end nothing; it closes 1.5 s after
the last voiced sample, ending at that sample + 100 ms. Every second the receiver of the manager's **camera** track gives inbound-rtp
`framesDecoded`; `video` is open while it grew within the last 2 s (opens at the sample that showed
growth, closes at the last one that did). A manager who leaves, or a track that goes away, closes
what was open at its last proof.

**Live badges.** Same decisions. An unknown display is sent as `shown`, an unknown speaker as
`unknown`, so no badge ever shows for missing facts. Since 2026-12-11 the display and speaker badges
are the "won't count" notices (below).

**Debug.** `?debug=1` shows the kit facts (version and age, screen, every speaker, the mic), the
page's sound (on/off, level, chosen output and the endpoint it maps to), each decision with its
reason, and per manager the audio level, talk and video state. The acoustic speaker check and the
browser's dead-mic RMS still run there, and only there, labelled "decides nothing", for comparison.

**Speaker check (debug only since 2026-12-09)** (`speaker-check.ts` + `public/station-witness/speaker-meter.worklet.js`). It plays
nothing: the test signal is the manager's own voice. The remote audio the page is playing and a
second, raw capture of the station's microphone (no echo cancellation, noise suppression or auto
gain) go into one worklet, which measures both in 20 ms frames in three voice bands (700, 1500,
3000 Hz). Every 20 s that holds at least 6 s of manager speech, the loudness pattern of what was
played is correlated with what the microphone heard, at every delay up to 0.8 s. 0.35 or more reads
`heard`, 0.12 or less reads `silent`, in between changes nothing. Two results in a row change the
state, back-dated to the first. Steady kitchen noise does not follow the manager's voice, so it
does not hide the pattern. The check only runs while a manager talks, which is the time the report
needs ("talking, but unheard").
It catches anything between the page and the room: Windows mute, tab mute, volume zero, a speaker
unplugged, switched off or turned down on its own knob.

History: the first rollout (2026-12-02) played an inaudible 17/18 kHz tone every 30 s instead. Most
stations read "Speaker muted" with a working speaker, because their camera microphones do not carry
that pitch, and an audible tone was not acceptable in the stores. Replaced on 2026-12-05.

A station is reported `silent` only after that device has clearly heard a manager through its own
speaker at least once (localStorage `station-speaker-heard`). Before that a failed check gives no
verdict (`uncalibrated`, shown as unchecked sound in the station table), so a manager's talking
time is never reduced by a microphone that cannot hear the speaker.

The thresholds come from simulated audio, not from station hardware: open the page with `?debug=1`
(or read `window.__stationWitness.snapshot()`), watch "alike" while a manager talks, and adjust
`__stationWitness.tuning` from the console, then set the constants.

**Two-way verification (2026-12-07).** From `SCREENS_VERIFY_FROM` (ScreensPizza `.env`, UTC;
default 2026-12-08 05:00, midnight in New York) a manager's time counts only where a station
confirmed it. Present is a face on the manager's camera while a station reported that manager
connected with its page on screen (`st_online` + `st_display shown`, saved under the manager's
user id). Talking said to a station counts only while that station reported the manager
connected, minus the time its speaker was proven silent. Time no station confirmed is
`present_unconfirmed` / `talking_unconfirmed`: not counted, shown in the report, the CSV
("Unconfirmed present hours", "Unconfirmed talking hours") and the daily aggregate. A station
that sends no reports (old password login, broken page) confirms nothing. Time before the
cut-off keeps the rules it was counted with.

**Live view = this shift.** The chip on the Screens page counts the manager's current shift
(connected time chained across breaks under 4 h, at most 16 h: the report's work day), not the
calendar day, and applies the same blocked / unheard / unconfirmed rules. The stations report
once a minute, so the last 2.5 minutes count on the manager's side until their reports arrive.
From `facts_from` (sent by `GET /usage/mine` in ms) the chip applies the fact-based rules
(`liveTotals(…, facts)` in `lib/screen-usage/live-totals.ts`, the same cases as ScreensPizza's
`FactBasedReportTest` in `live-totals.test.ts`); earlier time keeps the rules above unchanged.
One gap: the report reads a station's reporting days from ANY manager's `st_talk` / `st_video`
rows, but `/usage/mine` only returns this person's own rows. The chip therefore reads them from
the person's own rows, and accepts an optional `reporting_days` (station id → [start, end) ms)
from `/usage/mine` once ScreensPizza sends it. Until then, a manager whose video never reached a
station that reported facts for other managers that day can see more present time on the chip
than in the report.

**Live badge.** The station also publishes `{ type: "station-witness", display, displayReason, audio,
audioReason, camera, mic, speaker, at }` every 5 s on the data topic `station-witness`. The manager's tile
(`station-witness-badges.tsx`) accepts it only from a `station:` identity and shows the "won't count"
notices (below) and "Camera covered / unplugged", "Mic unplugged / dead". No message for
20 s shows nothing (an old station page). Since 2026-12-11 it may also carry `video` (below).

**Screen share.** While a manager shares their screen, the station keeps its self-view bottom-left
and shows the manager's camera bottom-right. With the camera off the inset shows "Camera off":
sharing is allowed, but camera-off time is never present.

### Manager probe: present is fail-closed

`components/screen-project/usage/usage-probe.tsx` + `lib/screen-usage/face-detector.ts`.
`UsageProbe`'s props did not change; everything below is derived inside it.

**The hole.** If MediaPipe failed to load (for example a manager blocking `/mediapipe/*`), an
uncovered camera counted as `visible`, which is present. Now only a face the detector found is
present, and every "can't check" case ends as camera state `unverified`:

| Situation | Result |
|---|---|
| Frame very dark or flat | `covered`, always, whatever the detector does |
| Detector ready, answers on this frame | `visible` (score ≥ 0.5) or `no_face` |
| Detector still loading | previous state kept, for at most **20 s** counted from the first load attempt of the page (`FACE_DETECTOR_GRACE_MS`); then `unverified` |
| Detector load failed | `unverified` at once. The load is tried again every **60 s** (`FACE_DETECTOR_RETRY_MS`); a load hanging that long is abandoned for a new one |
| No verdict possible: `detectFace` returns null (detector error), or the camera gives no picture | previous state kept for at most **20 s** (`CANT_TELL_GRACE_MS`); then `unverified` |
| Camera turned on while the detector is already known to be unavailable | the segment **starts** as `unverified`, not `visible` |

A state change still needs two identical readings (1 s apart since 2026-12-09, was 3 s) and is
back-dated to the first one.

**Face hold (2026-12-09)** (`lib/screen-usage/face-hold.ts`, tested in `face-hold.test.ts`). Present
still needs a detected face, but after the last detected face the camera stays `visible` for up to
**60 s** (`FACE_HOLD_MS`): a `no_face` or `unverified` reading inside the hold changes nothing; if no
face comes back, the segment is cut at the last face + 60 s, back-dated, without waiting for a second
reading. Covered and camera off are not held. The camera is sampled every **1 s** (`CAMERA_SAMPLE_MS`)
on the tiles whose camera is on; the detector's answer is cached per camera device for 0.9 s
(`detectFace`'s key is the track's `deviceId`), so the station rooms' tracks of one camera share one
detection a second instead of one each.
`unverified` is never present anywhere: the report, `live-totals.ts`, the Today chip
(`my-usage-today.tsx` says "Not counted: your camera can't be checked for a face. Reload the
page") and the debug panel. The camera segment is now opened and cut by the sampler itself
(`useCameraSampler`) instead of through React state, so a verdict is recorded when it is made.

`face-detector.ts`: `faceDetectorNow()` returns `{ detector, status }` (`loading` | `ready` |
`unavailable`), starts the first load and the retries, and is called on every sample.
`loadFaceDetector()` no longer caches a failed promise. `detectFace()` now returns
`{ score, box }` (the best detection's box as fractions of the frame **width**: centre `cx`,
`cy`, size `w`, `h`), cached per camera device for 0.9 s (per track for 2.5 s before 2026-12-09).

### Manager probe: flags

Three new segment kinds, recorded per tile with the tile's room. They are flags: they never add
to or take from present or talking time.

| Kind / state | Open while | Notes |
|---|---|---|
| `tab` / `hidden` | `document.visibilityState === "hidden"` and the tile is connected | The page and the cross-page mini-player live in the same tab, so one signal covers both surfaces |
| `device` / `virtual` | the camera is on and `mediaStreamTrack.label` matches a virtual camera | `VIRTUAL_CAMERA_NAMES` (matched anywhere, case-insensitive: virtual, ManyCam, Snap Camera, XSplit, DroidCam, Iriun, EpocCam, vMix, mmhmm, SplitCam, SparkoCam, e2eSoft, ChromaCam, AlterCam, Webcamoid, CamTwist, YouCam, iVCam, NewTek, v4l2loopback, "dummy video", Streamlabs, NVIDIA Broadcast, Avatarify, DeepFaceLive) and `VIRTUAL_CAMERA_WORDS` (whole words only: OBS, NDI, Camo, VCam) at the top of `usage-probe.tsx` |
| `liveness` / `static` | a face is detected but has not moved at all for 3 minutes (a photo) | see below |

**Static face.** While the reading is a face, the sampler follows the detected box. If over
**3 minutes** (`LIVENESS_WINDOW_MS`, 1 s cadence) the box centre moved less than **0.4% of the
frame width** on both axes (`LIVENESS_MAX_CENTRE_MOVE`) and its width and height changed less
than **0.4% of the frame width** (`LIVENESS_MAX_SIZE_CHANGE`), the segment opens, back-dated to
the start of that window; it closes at the first sample that moves. The camera state stays
`visible`. Guards against false flags: at least 90 samples in the window (30 at the old 3 s cadence)
(`LIVENESS_MIN_SAMPLES`); samples more than 15 s apart restart it (`LIVENESS_MAX_GAP_MS`, a
throttled page); and nothing is judged while the tab is hidden, where frames may be stale (the
`tab` flag covers that time). Whether 0.4% separates a photo from a person sitting very still
on every camera has **not been measured on real hardware**: the debug panel shows the live
numbers so the thresholds can be tuned.

### Rollout: ScreensPizza first

The recorder drops a batch the server permanently rejects (4xx, §16). A ScreensPizza that does
not know the new kinds or the `unverified` state would answer 422 to a whole batch, taking the
ordinary segments with it. As a guard, on a 422 `sendBatch` (`recorder.ts`) sends the batch
once more without the anti-cheat segments, so only those are lost. Deploy ScreensPizza before
the dashboard anyway.

### Types, live totals, debug panel

- `lib/screen-usage/types.ts`: `UsageKind` gains `tab` | `device` | `liveness`; `UsageState`
  gains `unverified` | `hidden` | `virtual` | `static`.
- `live-totals.ts`: present is only `visible`. New totals `unverified`, `presentTabHidden`
  (present ∩ tab hidden), `virtualCam`, `staticFace`. A kind or state this build does not know
  belongs to no list and is ignored, never counted (it used to throw on an unknown kind). The
  split of overlapping camera states is assumed to match `ScreenUsageReport.php`; check it
  against the backend when that lands.
- Debug panel: detector status (red when unavailable), "no verdict for N s" against the 20 s
  rule, the camera's device name and whether it looks virtual, a "Tab hidden" badge, how far the
  face moved and resized against 0.4% and how long it has been still against 180 s; the new
  totals and segment kinds. `usageDebug.removeProbe` now runs after the camera and mic
  cleanups, which used to bring a removed tile back as an empty entry.
- Day timeline (manager sheet): `unverified` in the camera lane and a new **Flags** lane; an
  unknown kind is left out (it used to be drawn as Talk to All).

### Report

ScreensPizza `GET /usage/report` adds, in seconds, on every `users[]` row and in `totals`:
`present_delivered`, `present_blocked`, `talking_heard`, `talking_unheard`, `unverified`,
`present_tab_hidden`, `virtual_cam`, `static_face`; `camera.unverified`; and on every
`screens[]` row the station's own `online`, `shown`, `hidden`, `heard`, `silent`, `covered`,
`camera_missing` (station camera unplugged), `mic_missing` (station mic unplugged or dead),
`unchecked_display`, `unchecked_audio` (online, but the page / speaker check gave no verdict),
`device_bound_at`, `rejected_joins`, `last_rejected_at`. All are optional in the types
(`UsageWitnessFields`): days stored before 2026-12-02 lack them. They are read through
`lib/screen-usage/witness.ts` (`deliveryOf`, `flagsOf`, `stationWitnessOf`), where missing = 0.

**Not verified.** Time with no station report is in neither delivered nor blocked:
`present − delivered − blocked` (same for talking). The page shows it as "not verified", never
as a failure; when no station reported at all the tiles show "—" and "No station report yet".

- **KPIs:** two split tiles. *Reached the store*: Delivered % of present | Blocked % of present,
  with the not-verified time. *Heard in the store*: Heard % of talking | Unheard % of talking.
- **Camera breakdown:** an `unverified` slice (violet, `USAGE_COLORS.unverified`).
- **Managers table and sheet:** sortable Delivered, Blocked, Heard, Unheard, and a **Flags**
  cell (`usage-flags.tsx`: camera not verified, tab hidden while present, virtual camera, face
  not moving, each with its duration; sorts by total flagged time). The sheet adds "Reached the
  store" and "Flags" sections.
- **Stations: shown and heard** (`station-witness-table.tsx`, section id `witness`): one row
  per station with device set (since when) or "No device", other devices that tried the link
  (count and last time, flagged red when > 0), online, shown % of online, shown, hidden, speaker
  heard, speaker silent, station camera covered, **Camera unplugged** and **Microphone
  unplugged or dead** (red when > 0). Unchecked page / speaker time is a muted second line
  under Shown / Speaker heard. *Hidden* covers every way the page is not on screen: covered by
  another window, minimised, not full screen, or the monitor unplugged or swapped. *Silent*
  covers: muted in Windows, muted or turned down on the speaker itself, speaker unplugged or
  switched off. It is its own table rather than more columns
  on the Screens table: that table defaults to screens added up by name over all stores, where
  a device binding and refused joins have no meaning.
- **At a glance:** managers blocked (or unheard) for ≥ 20% of their present (talking) time and
  ≥ 15 min; stations hidden (or silent) for more than 50% of their time online, once online
  ≥ 30 min; stations whose camera or microphone was unplugged; links another device tried; managers with a static face or a virtual camera; total
  unverified camera time. Constants at the top of `monitoring-report.tsx`.
- **How each number is calculated** (`metric-definitions.tsx`, i18n `screenMonitoring.how.*`,
  en + ar) explains every new number and quotes these thresholds. Change both together.

### Stations kit (HQ only, 2026-12-09)

The monitoring page ends with a **Stations kit** table (`monitoring/stations-kit-table.tsx`,
section id `stations-kit`): one row per station of the selected stores, from ScreensPizza
`GET /kiosk/stations?stores[]=` (the kit's heartbeat, stored per station) through the proxy
`GET /api/screen-project/kiosk/stations` → `screenUsageService.getKioskStations` →
`useKioskStations` (`lib/hooks/use-kiosk-stations.ts`). A 403 (not HQ: the pizzasys rule is
unscoped) or 404 (a backend without kits) hides it silently, like the station links section. Rows
are sorted problems first (`lib/station-witness/kit-status.ts`): **Not linked** (no device opened
the link), **Old kit** (linked, never sent a heartbeat), **Not reporting** (no heartbeat for 3 min),
**Outdated** (not the current kit version), **Fine**. Columns: status, store, station, link, kit
version, last seen, screen (in front / full screen / monitors / display off), the default speaker
(name, level, muted), the microphone, the updater state (note in the tooltip). en + ar under
`screenMonitoring.kit`.

### Station links admin (HQ only)

In the Stations dialog (`stations-dialog.tsx` mounts `station-links-section.tsx`), loaded only
while the dialog is open:

- Per station: **No link** / **Waiting for a device** / **Device set**, device set since, last
  seen, a device summary (system, browser, screen size, phone or touch screen, IP) and, in red,
  "Another device tried this link N times" with the last time and that device.
- **Create link** / **Replace link** (confirm: the old link stops working and the station PC
  must be set up again). The key comes back once; the section shows
  `{origin}/{locale}/station/{key}` with **Copy link**. The key is held in component state only
  and is gone when the dialog closes: never in storage, the URL or a log.
- **Allow a new device** (confirm): keeps the link, clears the binding.
- A **403** (not HQ) or **404** (a backend without station links) hides the whole section
  silently. Other failures show an error with Try again.

Flow: `StationLinksSection` → `useStationLinks` (`lib/hooks/use-station-links.ts`) →
`screenProjectService.getStationLinks / createStationLink / resetStationDevice` → proxies:

| Route | Upstream |
|---|---|
| `GET /api/screen-project/station-links?store={storeNumber}` | `GET {BASE}/station-links?store=` → `{ stations: StationLinkStatus[] }` |
| `POST /api/screen-project/station-links/[stationId]` | `POST {BASE}/station-links/{stationId}` → `{ key }` (creates or rotates) |
| `POST /api/screen-project/station-links/[stationId]/reset-device` | `POST {BASE}/station-links/{stationId}/reset-device` → 204 |

All three go through `station-links/_lib/upstream.ts`: `requireAuthorization`, the bearer token
forwarded, 15 s timeout, `Cache-Control: no-store`, upstream status and body passed through.
`stationId` must be digits. Access is decided upstream by the pizzasys auth rules.

### Exact live counter, quicker talk, far faces, "won't count" notices (2026-12-11)

Contract 2. Tests: `decisions.test.ts`, `settled.test.ts`, `face-detector.test.ts`, `wont-count.test.ts`.

**Talk (§A)** (`lib/station-witness/decisions.ts`, `createTalkTracker`). Real speech dips between
syllables and words, so short replies never made a 300 ms unbroken run. Now, from the same 100 ms
inbound-rtp samples: voiced = fresh level ≥ `TALK_MIN_LEVEL` (0.01); a stretch opens when
`TALK_OPEN_VOICED` (3) of the last `TALK_OPEN_WINDOW_SAMPLES` (5) samples are voiced, back-dated to the
first voiced one in the window; it closes `TALK_JOIN_GAP_MS` (1.5 s) after the last voiced sample,
ending at that sample + `TALK_SAMPLE_MS` (100 ms). Samples further apart than the window (a throttled
page) never add up to an opening. A single voiced sample opens nothing; a 1 s reply counts about 1 s.

**Live counter (§C)** (`lib/hooks/use-my-screen-usage.ts`, `my-usage-today.tsx`, `lib/screen-usage/settled.ts`).
`GET /usage/mine` now returns `settled: { since, until, totals }` (null when not on a shift): the
report's own numbers for [since, until), where `until` is the earliest of now, the person's latest
segment push and the latest witness push of every station they are (or were in the last 2 min)
connected to. The chip and the card show `settled.totals` for present, talking and connected, never
the time after `until`, with "Counted up to HH:MM" and, from one minute on, a grey "Checking the last
N min". Re-read every 30 s (was 60 s) and after each push of this page. If the server's number for the
same shift is ever lower than the one shown before, both are logged to the console
(`[screen-usage] the settled total went down…`) and the server's number is shown. The split under each
number (no face, covered, silent, dead mic, …) is still this page's live count (`live-totals.ts`) over
the server's shift, labelled "Live estimate". An older ScreensPizza without `settled`: the live count is
shown as the numbers, with "Estimate: counted on this page, the report may differ."

**Far faces (§D)** (`lib/screen-usage/face-detector.ts`). When the whole frame has no face at
`FACE_MIN_CONFIDENCE`, one crop pass runs the same detector on crops drawn to a canvas at their native
pixels (the model then sees them larger): the centre 60 %, then the left and the right half of the
upper 70 % (`FACE_CROPS`). The first crop with a face wins; its box is mapped back to whole-frame
coordinates (`mapCropBox`, fractions of the frame width as before), so the liveness window and the
box logic in `usage-probe.tsx` never see crop coordinates. A crop failure keeps the whole frame's
answer. Extra work only while no face is found, at most one pass per sample (the 0.9 s per-camera
cache); 1 s sampling, the 60 s hold and fail-closed are unchanged.

**"Won't count" notices (§E)** (`lib/station-witness/wont-count.ts`, `station-witness-badges.tsx`).
On the manager's own tiles, while it happens, in en and ar, built only from proven causes:

| Notice | From |
|---|---|
| Talking isn't counted: the station's speaker is muted | `audio` silent, `audioReason` `page_muted` / `speaker_muted` |
| … the station's speaker is below 30% | `page_low` / `speaker_low` / `too_quiet` (the tooltip says page or Windows) |
| … the station has no speaker | `no_speaker` |
| … no sound is coming out of the station's speaker | `no_output` |
| You're not counted as present: the station's screen is covered | `display` hidden, `tab_hidden` / `unfocused` (or no reason, an older page) |
| … the station's screen is off | `display_off` / `no_monitor` |
| … the station's screen is not full screen | `windowed` |
| … no face on your camera | this tile's probe state `no_face` (only after the 60 s hold ran out) |
| … your camera is covered / is off | probe state `covered` / the manager's camera switched off |
| … your video isn't reaching the station | the station's `video[userId] === false`, while the manager's camera is on |

Silent with no reason, `unverified` and anything unknown show nothing. Station faults (screen,
speaker) show on every tile; the manager's own camera and video notices only on the main tile, the
one present is counted for. The main tile shows the sentence (and a tooltip with the exact setting);
side tiles show the icon with the sentence as its tooltip, in the same top-right stack as before. The
old "Screen covered / Screen off / No monitor / Speaker muted" badges are gone; the station's own
camera and mic badges stay, now translated. The tile reads its probe through `usageDebug.probe(key)`
(`probeKeyOf(surface, room)`).

The station message gains an optional `video: { [userId]: boolean }` (`witness-message.ts`): from
`manager-media.ts`, whether the station decodes that manager's camera frames (the `video` tracker), for
every manager the station has watched longer than 2 s. Older station pages don't send it, and then
nothing is said about video.

---

## 18. Drive-thru permission and timed visits (2026-12-08)

One pizzasys permission, `drive thru`, decides two things. It is given through a **role held at the store**, so its rules are `scoped` and the dashboard probes them with the store's numeric id: it works at the stores where the role is held. (A global `none` rule would ignore a store role — that is why it is scoped.) ScreensPizza also reads it from `ext.store.per_store_permissions`, which pizzasys sends for a scoped rule, to send holders' `/tokens/supervisor` to a visit.

| Who | Drive Thru | Other stations |
|---|---|---|
| Holds `drive thru` | Yes, exactly as before (shared `supervisor:{storeId}` identity, voice only, no timer) | **Timed visits** (below) |
| `screens user` / `screens manager` without it | **No** (button hidden, server refuses) | Unchanged: untimed, shared identity |
| Super admin | Yes | Unchanged: untimed (never timed) |

### Timed visits

- **Own identity.** `supervisor:{storeId}:visit:{visitId}` — unique per visit, so a visitor never kicks a manager or another visitor out of a room (LiveKit `DUPLICATE_IDENTITY`), and is never kicked by them. The `supervisor:` prefix keeps the station witness and the usage-debug relay working.
- **One clock per visit**, covering every station joined. `SCREENS_VISIT_MINUTES` (10). Asking for tokens again (retry, second tab, other stations) reuses the running visit and its deadline; only after it ends does joining start a new one. Rejoining right after is allowed.
- **Extend** adds `SCREENS_VISIT_EXTEND_MINUTES` (5), and is allowed only in the last `SCREENS_VISIT_EXTEND_WINDOW_SECONDS` (60): one per period, no stacking, unlimited in total. The server refuses earlier (`409 too_early`) and after the end (`410 ended`).
- **Cut-off.** The browser leaves at the deadline (`ScreenVisitWatcher` → `expiredVisitId` → the page's `exitSession("expired")`, the mini-player closes). ScreensPizza's `screens:end-visits` (every 15 s) also removes the identity from every room of the visit, for a browser that doesn't.
- The countdown runs on the browser's clock from `expires_in`, so a wrong system clock doesn't matter. The warning sound plays when the extend window opens.
- Usage is recorded for a visitor only where the `POST /*/usage/segments` rule passes (i.e. they also hold `screens user`).
- **Shared rooms.** A station room can now hold several managers at once (the store manager and visitors). `screen-tile.tsx` therefore picks video by identity: a manager's tile shows the station (`station:`) only, never another manager; the station screen shows every manager (`supervisor:`) on camera, side by side from two (`stationCameraGrid`); a screen share still fills it. Everyone hears everyone. Settings are re-sent to the station only when the STATION (re)connects, and a tile that joins a room another manager is already in does not push its own defaults (mic, camera, volumes, full screen, monitor) over theirs — only changes made after joining are sent.

### API (ScreensPizza)

| Route | What |
|---|---|
| `POST /{storeId}/tokens/drive-thru` | The Drive Thru token. 404 `no_drive_thru` when the store has none |
| `POST /{storeId}/tokens/visit?stations[]=` | Supervisor-style tokens + `visit {id, expires_at, expires_in, extensions, extend_minutes, extend_window}` |
| `POST /{storeId}/tokens/visit/{visit}/extend` | `{ visit }`, or 409 `too_early` (`opens_in`), 410 `ended`, 404 |
| `POST /{storeId}/tokens/supervisor` | Never returns the Drive Thru now; 403 `visit_required` for holders of `drive thru` (not super admins) |
| `POST /{storeId}/tokens/observer` | Never returns the Drive Thru now |

### Files

| File | Role |
|---|---|
| `lib/store/screen-visit.store.ts` | The running visit (memory only), extend, expiry |
| `components/screen-project/visit/` | `VisitTimer` (bar + PiP), `ScreenVisitWatcher` (mounted in the PiP overlay), `use-visit-clock.ts` |
| `lib/hooks/use-screen-project.ts` | token type `"visit"` |
| `app/api/screen-project/[storeId]/tokens/{drive-thru,visit,visit/[visitId]/extend}` | BFF proxies (`_lib/forward-token.ts`) |
| `components/screen-project/drive-thru/*` | gated on `/*/tokens/drive-thru`; media library only where the media rule passes |

---

## 19. Media library across stores (2026-12-08)

Holders of the **`screens media`** permission send one image or video to many stores at once, and see
and control every station's media at their stores. Page: `/dashboard/screen-project/media` (sidebar:
Screen Project › Media Library, and its bottom-nav mirror), shown when `GET /media-library` is allowed
at any of the user's stores.

**Permission.** `screens media` is store-scoped: it comes through a role held AT a store (pizzasys role
"Screens Media"); the head holds the role globally too. Every endpoint is a `scoped` rule with
`store_match_policy` all, reading the stores from ONE field (`stores` in the query or body, `store` on a
chunk), so one store the person lacks refuses the whole request. The page only ever offers the stores
where `canAccessRoute(GET /media-library, store)` passes. The per-station library (the sheet on a tile)
is unchanged and still `screens user` / `screens manager`.

**Upload once, copied by the server.** The browser uploads the file ONE time (2 MB chunks, the same
retry/stall logic as the per-station library: `withRetry`, `describeUpload` exported from
`use-screen-project-media.ts`). ScreensPizza joins the chunks into a master file, answers 202, and after
the response (`CopyMediaBroadcast` → `MediaBroadcaster`) copies it **once per chosen store**
(`station-media/{store}/shared/broadcast-{id}.ext`); the screens CHOSEN on the page (`stations`, station ids,
each at one of the chosen stores, else 422) get a `station_media` row pointing at the store's copy, with
`broadcast_id` set. The page picks screens by name across stores ("Make line" everywhere) or one by one
under each store; a store's screens start chosen except the Drive Thru. Without `stations` every station
of the store gets it (the Drive Thru only with `include_drive_thru`). "Make it the primary media" makes it each station's primary. Each store's stations are
told at once over LiveKit (server `SendData`, the same `media-update` message on topic `station-media` a
supervisor's sheet sends), so a running station switches without a reload; an offline one gets it from its
next token. A copy run a deploy or crash stops is finished by `screens:media-broadcasts:resume` (every
5 min; stores already done are skipped).

**Deleting.** A store's copy is shared by its stations, so the file goes only with the last row that
points at it (`StationMedia::deleteWithFile`, also used by the per-station bulk delete).

| Call (ScreensPizza) | BFF | What |
|---|---|---|
| `GET /media-library?stores[]=` | `GET /api/screen-project/media-library?stores=` | every station's media + the last 30 uploads sent to those stores (cut to them) |
| `POST /media-library/uploads` `{stores, total_chunks}` | same path | starts an upload for those stores |
| `POST /media-library/uploads/{id}/chunks/{i}?store=X` | same path | one chunk; X is one of the upload's stores |
| `POST /media-library/uploads/{id}/complete` `{stores, type, …, is_primary, include_drive_thru}` | same path | joins the file, 202, copies after |
| `POST /media-library/media/primary` `{stores, ids}` | same path | each id becomes its station's primary |
| `DELETE /media-library/media` `{stores, ids}` | same path | deletes them |

An upload belongs to whoever started it (404 for anyone else), and `complete` may only name stores chosen
at the start. A media id at a store the request does not name is a 404.

**Page** (`components/screen-project/media-library/all-stores/`): "Send to stores" (pick stores, the two
switches, the same dropzone), "Recent uploads" (copy progress `n of N` while the server copies — the page
polls every 3 s until it is done — failures per store, and "Make primary everywhere" / "Delete everywhere"
over every copy still on a screen), and "Screens by store" (each store folds open to its stations, each
with the same `MediaGrid` as the per-station sheet). Hook `lib/hooks/use-screen-media-library.ts`, service
`lib/api/services/screen-media-library.service.ts`, BFF `app/api/screen-project/media-library/**`.
