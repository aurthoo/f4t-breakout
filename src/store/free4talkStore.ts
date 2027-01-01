import { create } from "zustand";
import type { Participant, RoomPhase } from "../utils/protocol";

export type Free4TalkParticipant = Participant;
export type Free4TalkDisplayMode = "NORMAL" | "MINIMIZED";

export interface Free4TalkStore {
  me: Participant | null;
  participantList: Participant[];
  readyPlayers: Set<string>;
  roomPhase: RoomPhase;
  epoch: number;
  hostMissing: boolean;
  displayMode: Free4TalkDisplayMode | null;
  isReady: boolean;
  myBestScore: number;
  setMe: (me: Participant | null) => void;
  setParticipantList: (participantList: Participant[]) => void;
  setPlayerReady: (id: string, ready: boolean) => void;
  setReadyIds: (ids: string[]) => void;
  setRoomPhase: (phase: RoomPhase) => void;
  setEpoch: (epoch: number) => void;
  setHostMissing: (hostMissing: boolean) => void;
  setDisplayMode: (displayMode: Free4TalkDisplayMode | null) => void;
  setReady: (isReady: boolean) => void;
  setMyBestScore: (score: number) => void;
  clearReadyPlayers: () => void;
}

export const useFree4TalkStore = create<Free4TalkStore>()((set) => ({
  me: null,
  participantList: [],
  readyPlayers: new Set<string>(),
  roomPhase: "lobby",
  epoch: 1,
  hostMissing: false,
  displayMode: null,
  isReady: false,
  myBestScore: 0,
  setMe: (me) => set({ me }),
  setParticipantList: (participantList) => set({ participantList }),
  setPlayerReady: (id, ready) =>
    set((state) => {
      const players = new Set(state.readyPlayers);
      if (ready) players.add(id);
      else players.delete(id);
      return { readyPlayers: players };
    }),
  setReadyIds: (ids) =>
    set((state) => {
      const next = new Set(ids);
      const current = state.readyPlayers;
      if (current.size === next.size && [...current].every((id) => next.has(id))) {
        return state;
      }
      return { readyPlayers: next };
    }),
  setRoomPhase: (roomPhase) => set({ roomPhase }),
  setEpoch: (epoch) => set({ epoch }),
  setHostMissing: (hostMissing) => set({ hostMissing }),
  setDisplayMode: (displayMode) => set({ displayMode }),
  setReady: (isReady) => set({ isReady }),
  setMyBestScore: (score) => set({ myBestScore: score }),
  clearReadyPlayers: () => set({ readyPlayers: new Set<string>() }),
}));