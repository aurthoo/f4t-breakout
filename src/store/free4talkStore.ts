import { create } from "zustand";

export interface Free4TalkParticipant {
  id: string;
  role: "OWNER" | "GUEST";
}

export type Free4TalkDisplayMode = "NORMAL" | "MINIMIZED";
export type GamePhase = "lobby" | "playing" | "over";

interface Free4TalkStore {
  me: Free4TalkParticipant | null;
  participantList: Free4TalkParticipant[];
  participantScores: Record<string, number>; // id → best score in points
  displayMode: Free4TalkDisplayMode | null;
  isReady: boolean;
  myBestScore: number; // local player's best score (for sharing)
  gamePhase: GamePhase; // lobby / playing / over
  readyPlayers: Set<string>; // participant IDs ready to play
  setMe: (me: Free4TalkParticipant | null) => void;
  setParticipantList: (participantList: Free4TalkParticipant[]) => void;
  setParticipantScore: (id: string, score: number) => void;
  setMyBestScore: (score: number) => void;
  setDisplayMode: (displayMode: Free4TalkDisplayMode | null) => void;
  setReady: (isReady: boolean) => void;
  setGamePhase: (phase: GamePhase) => void;
  addReadyPlayer: (id: string) => void;
  removeReadyPlayer: (id: string) => void;
  clearReadyPlayers: () => void;
}

export const useFree4TalkStore = create<Free4TalkStore>()((set) => ({
  me: null,
  participantList: [],
  participantScores: {},
  displayMode: null,
  isReady: false,
  myBestScore: 0,
  gamePhase: "lobby",
  readyPlayers: new Set(),
  setMe: (me) => set({ me }),
  setParticipantList: (participantList) => set({ participantList }),
  setParticipantScore: (id, score) =>
    set((state) => {
      const scores = { ...state.participantScores };
      scores[id] = score;
      return { participantScores: scores };
    }),
  setMyBestScore: (score) => set({ myBestScore: score }),
  setDisplayMode: (displayMode) => set({ displayMode }),
  setReady: (isReady) => set({ isReady }),
  setGamePhase: (phase) => set({ gamePhase: phase }),
  addReadyPlayer: (id) =>
    set((state) => {
      const players = new Set(state.readyPlayers);
      players.add(id);
      return { readyPlayers: players };
    }),
  removeReadyPlayer: (id) =>
    set((state) => {
      const players = new Set(state.readyPlayers);
      players.delete(id);
      return { readyPlayers: players };
    }),
  clearReadyPlayers: () => set({ readyPlayers: new Set() }),
}));
