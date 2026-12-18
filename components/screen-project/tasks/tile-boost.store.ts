import { create } from "zustand";

/**
 * Rooms whose tile should be pulled at HIGH video quality although it is a
 * side tile (which normally asks for the low simulcast layer). A camera
 * screenshot raises one for a moment so the picture is sharp, then lets go.
 * screen-project-view.tsx reads `rooms` into each tile's `videoQuality`.
 */
interface TileBoostState {
  rooms: string[];
  boost: (room: string) => void;
  release: (room: string) => void;
}

export const useTileBoostStore = create<TileBoostState>()((set) => ({
  rooms: [],
  boost: (room) => set((s) => (s.rooms.includes(room) ? s : { rooms: [...s.rooms, room] })),
  release: (room) => set((s) => ({ rooms: s.rooms.filter((r) => r !== room) })),
}));
