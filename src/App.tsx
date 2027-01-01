import { useCallback, useEffect, useMemo, useRef } from "react";
import "./App.css";
import "./Lobby.css";
import Game, { type GameAction, type GameHandle } from "./components/Game";
import { Lobby } from "./components/Lobby";
import {
  useFree4TalkStore,
  type Free4TalkDisplayMode,
} from "./store/free4talkStore";
import { useGameStore } from "./store/gameStore";
import { buildRoster,
  canStart,
  encodeAction,
  encodeMessage,
  isNewer,
  parseAppMessage,
  startBlockedReason,
  type AppMessage,
  type BoardMessage,
  type RoomMessage,
  type RoomPhase,
  type StateMessage,
} from "./utils/protocol";
import { pushGuestSnapshot, type GuestSnapshot } from "./utils/guestInterpolation";
import type { Brick } from "./utils/breakout";

type Free4TalkEvent<T> = CustomEvent<{ from: string; data: T }>;

const EMPTY_ROSTER = {
  players: [],
  hostMissing: false,
  seat1: null,
  seat2: null,
};

interface RoomSnapshot {
  me: { id: string; role: "OWNER" | "GUEST" } | null;
  participantList: { id: string; role: "OWNER" | "GUEST" }[];
  readyPlayers: Set<string>;
  roomPhase: RoomPhase;
  epoch: number;
  hostMissing: boolean;
}

function App() {
  const free4TalkRef = useRef<ReturnType<typeof window.Free4Talk> | null>(null);
  const gameRef = useRef<GameHandle>(null);
  const stateRef = useRef<StateMessage | null>(null);
  const boardRef = useRef<Brick[] | null>(null);
  const snapshotsRef = useRef<GuestSnapshot[]>([]);
  const lastFullRef = useRef<StateMessage | null>(null);

  const me = useFree4TalkStore((state) => state.me);
  const participantList = useFree4TalkStore((state) => state.participantList);
  const readyPlayers = useFree4TalkStore((state) => state.readyPlayers);
  const roomPhase = useFree4TalkStore((state) => state.roomPhase);
  const epoch = useFree4TalkStore((state) => state.epoch);
  const hostMissing = useFree4TalkStore((state) => state.hostMissing);
  const isReady = useFree4TalkStore((state) => state.isReady);
  const best = useGameStore((state) => state.best);
  const displayMode = useFree4TalkStore((state) => state.displayMode);

  const epochRef = useRef(epoch);
  const revRef = useRef(0);
  const lastRoomRev = useRef<{ epoch: number; rev: number } | null>(null);
  const lastStateRev = useRef<{ epoch: number; rev: number } | null>(null);
  const lastBoardRev = useRef<{ epoch: number; rev: number } | null>(null);
  const lastRosterKey = useRef("");
  const hadOpponentRef = useRef(false);

  const roomRef = useRef<RoomSnapshot>({
    me: null,
    participantList: [],
    readyPlayers: new Set<string>(),
    roomPhase: "lobby",
    epoch: 1,
    hostMissing: false,
  });

  const roster = useMemo(() => {
    if (!me) return EMPTY_ROSTER;
    return buildRoster(me, participantList, readyPlayers);
  }, [me, participantList, readyPlayers]);

  const isOwner = me?.role === "OWNER";

  useEffect(() => {
    epochRef.current = epoch;
  }, [epoch]);

  useEffect(() => {
    roomRef.current = {
      me,
      participantList,
      readyPlayers,
      roomPhase,
      epoch,
      hostMissing,
    };
  }, [me, participantList, readyPlayers, roomPhase, epoch, hostMissing]);

  const nextRev = (): number => {
    revRef.current += 1;
    return revRef.current;
  };

  const guestIds = (): string[] =>
    roomRef.current.participantList
      .filter((participant) => participant.id !== roomRef.current.me?.id)
      .map((participant) => participant.id);

  const sendToGuests = useCallback((message: AppMessage): void => {
    const ids = guestIds();
    if (ids.length === 0) return;
    try {
      window.Free4Talk().sendTcpMessage(ids.join("|"), encodeMessage(message));
    } catch {
      // The room may be closing; the next roster/state message will catch up.
    }
  }, []);

  const sendToGuestsLive = useCallback((message: AppMessage): void => {
    const ids = guestIds();
    if (ids.length === 0) return;
    try {
      window.Free4Talk().sendUdpMessage(ids.join("|"), encodeMessage(message));
    } catch {
      // Best effort: the owner's TCP keyframes keep the guest moving.
    }
  }, []);

  const applyRoomState = (
    players: { id: string; role: "OWNER" | "GUEST"; ready: boolean; seat: number | null }[],
    phase: RoomPhase,
    nextEpoch: number,
    missingHost: boolean,
  ): void => {
    epochRef.current = nextEpoch;
    roomRef.current = {
      ...roomRef.current,
      readyPlayers: new Set(players.filter((player) => player.ready).map((player) => player.id)),
      roomPhase: phase,
      epoch: nextEpoch,
      hostMissing: missingHost,
    };
    useFree4TalkStore.getState().setReadyIds(
      players.filter((player) => player.ready).map((player) => player.id),
    );
    useFree4TalkStore.getState().setEpoch(nextEpoch);
    useFree4TalkStore.getState().setRoomPhase(phase);
    useFree4TalkStore.getState().setHostMissing(missingHost);
  };

  const lastRoomSignatureRef = useRef("");

  const broadcastRoom = useCallback(
    (ready: Set<string>, phase: RoomPhase, nextEpoch?: number): void => {
    if (me?.role !== "OWNER") return;
    const epochValue = nextEpoch ?? epochRef.current;
    epochRef.current = epochValue;
    const rosterNow = buildRoster(me, participantList, ready);
    const signature = `${epochValue}|${phase}|${rosterNow.players
      .map((player) => `${player.id}:${player.role}:${player.ready}:${player.seat}`)
      .join("|")}`;
    if (signature === lastRoomSignatureRef.current) return;
    lastRoomSignatureRef.current = signature;
    const missingHost = rosterNow.hostMissing;
    const room: RoomMessage = {
      kind: "ROOM",
      v: 1,
      epoch: epochValue,
      rev: nextRev(),
      phase,
      players: rosterNow.players,
    };
    sendToGuests(room);
    useFree4TalkStore.getState().setReadyIds([...ready]);
    useFree4TalkStore.getState().setEpoch(epochValue);
    useFree4TalkStore.getState().setRoomPhase(phase);
    useFree4TalkStore.getState().setHostMissing(missingHost);
    roomRef.current = {
      ...roomRef.current,
      readyPlayers: new Set(ready),
      roomPhase: phase,
      epoch: epochValue,
      hostMissing: missingHost,
    };
  }, [me, participantList, sendToGuests]);

  const startGame = (): void => {
    if (!me || me.role !== "OWNER") return;
    if (!canStart(roster, true, "lobby")) return;
    hadOpponentRef.current = roster.seat2 !== null;
    broadcastRoom(readyPlayers, "playing", epochRef.current + 1);
  };

  const restartGame = (): void => {
    if (me?.role !== "OWNER") return;
    hadOpponentRef.current = roster.seat2 !== null;
    broadcastRoom(readyPlayers, "playing", epochRef.current + 1);
  };

  const toLobby = (): void => {
    if (me?.role !== "OWNER") return;
    broadcastRoom(new Set<string>(), "lobby", epochRef.current + 1);
  };

  const sendActionToOwner = (action: GameAction): void => {
    if (!me || me.role === "OWNER") return;
    const ownerId = roster.seat1;
    if (!ownerId) return;
    try {
      window.Free4Talk().sendTcpMessage(
        ownerId,
        encodeAction(epochRef.current, action.type, action.x, action.seat),
      );
    } catch {
      // Drop the action if the room is closing.
    }
  };

  const handleRemoteAction = (from: string, action: Extract<AppMessage, { kind: "ACTION" }>): void => {
    if (me?.role !== "OWNER") return;
    switch (action.type) {
      case "READY": {
        const next = new Set(roomRef.current.readyPlayers);
        if (next.has(from)) next.delete(from);
        else next.add(from);
        broadcastRoom(next, roomRef.current.roomPhase);
        break;
      }
      case "START":
        startGame();
        break;
      case "RESTART":
        restartGame();
        break;
      case "LOBBY":
        toLobby();
        break;
      case "MOVE":
      case "LAUNCH": {
        const senderSeat =
          roster.seat1 === from ? 1 : roster.seat2 === from ? 2 : null;
        if (senderSeat === null) break;
        if (action.seat !== senderSeat) break;
        gameRef.current?.applyAction(action);
        break;
      }
      case "CONTINUE": {
        const senderSeat =
          roster.seat1 === from ? 1 : roster.seat2 === from ? 2 : null;
        if (senderSeat === null) break;
        gameRef.current?.applyAction(action);
        break;
      }
      default:
        break;
    }
  };

  const handleMessage = (event: Event): void => {
    const detail = (event as Free4TalkEvent<string>).detail;
    if (!detail || typeof detail.data !== "string") return;
    const message = parseAppMessage(detail.data);
    if (!message) return;

    switch (message.kind) {
      case "ROOM": {
        if (!isNewer(lastRoomRev.current, message)) return;
        lastRoomRev.current = { epoch: message.epoch, rev: message.rev };
        const epochChanged = message.epoch !== roomRef.current.epoch;
        const missingHost =
          me?.role === "GUEST" && !message.players.some((p) => p.role === "OWNER");
        if (epochChanged) {
          snapshotsRef.current.length = 0;
          lastFullRef.current = null;
          boardRef.current = null;
        }
        applyRoomState(
          message.players,
          message.phase === "over" ? "playing" : message.phase,
          message.epoch,
          missingHost,
        );
        break;
      }
      case "STATE": {
        if (!isNewer(lastStateRev.current, message)) return;
        lastStateRev.current = { epoch: message.epoch, rev: message.rev };
        stateRef.current = message;
        pushGuestSnapshot(snapshotsRef.current, message);
        if (message.events.length > 0 || message.board) {
          lastFullRef.current = message;
          if (message.board) boardRef.current = message.board;
        }
        break;
      }
      case "BOARD": {
        if (!isNewer(lastBoardRev.current, message)) return;
        lastBoardRev.current = { epoch: message.epoch, rev: message.rev };
        boardRef.current = message.bricks;
        break;
      }
      case "ACTION":
        handleRemoteAction(detail.from, message);
        break;
      case "REQUEST":
        if (me?.role === "OWNER") gameRef.current?.resync();
        break;
      default:
        break;
    }
  };

  const onPublish = (
    message: Omit<StateMessage, "epoch" | "rev"> | Omit<BoardMessage, "epoch" | "rev">,
  ): void => {
    const stamped = {
      ...message,
      epoch: epochRef.current,
      rev: nextRev(),
    } as AppMessage;
    sendToGuests(stamped);
  };

  const onPublishLive = (message: Omit<StateMessage, "epoch" | "rev">): void => {
    const stamped = {
      ...message,
      epoch: epochRef.current,
      rev: nextRev(),
    } as AppMessage;
    sendToGuestsLive(stamped);
  };

  const handlersRef = useRef<{ handleMessage: (event: Event) => void }>({
    handleMessage: () => {},
  });

  useEffect(() => {
    handlersRef.current.handleMessage = handleMessage;
  });

  useEffect(() => {
    const free4Talk =
      free4TalkRef.current ?? (free4TalkRef.current = window.Free4Talk());

    const onMe = (event: Event) => {
      const { data: nextMe } = (event as Free4TalkEvent<{ id: string; role: "OWNER" | "GUEST" }>)
        .detail;
      useFree4TalkStore.getState().setMe(nextMe);
    };

    const onParticipantList = (event: Event) => {
      const { data: list } = (event as Free4TalkEvent<{ id: string; role: "OWNER" | "GUEST" }[]>)
        .detail;
      useFree4TalkStore.getState().setParticipantList(list);
    };

    const onDisplayMode = (event: Event) => {
      const { data: mode } = (event as Free4TalkEvent<Free4TalkDisplayMode>).detail;
      useFree4TalkStore.getState().setDisplayMode(mode);
    };

    const onReady = (event: Event) => {
      void event;
      useFree4TalkStore.getState().setReady(true);
    };

    const onMessage = (event: Event) => handlersRef.current.handleMessage(event);

    window.addEventListener("free4talk:me", onMe);
    window.addEventListener("free4talk:participant-list", onParticipantList);
    window.addEventListener("free4talk:display-mode", onDisplayMode);
    window.addEventListener("free4talk:ready", onReady);
    window.addEventListener("free4talk:message", onMessage);

    // READY proves the listeners are attached. The interval retry below covers a
    // parent that fired its events before this effect ran.
    free4Talk.sendReady();
    return () => {
      window.removeEventListener("free4talk:me", onMe);
      window.removeEventListener("free4talk:participant-list", onParticipantList);
      window.removeEventListener("free4talk:display-mode", onDisplayMode);
      window.removeEventListener("free4talk:ready", onReady);
      window.removeEventListener("free4talk:message", onMessage);
    };
  }, []);

  useEffect(() => {
    if (displayMode === "MINIMIZED") {
      useGameStore.getState().setMuted(true);
    }
  }, [displayMode]);

  useEffect(() => {
    if (!me || me.role !== "OWNER" || roomPhase !== "playing") return;
    const key = participantList.map((participant) => participant.id).join("|");
    if (lastRosterKey.current === key) return;
    lastRosterKey.current = key;
    broadcastRoom(readyPlayers, "playing");
    gameRef.current?.resync();
  }, [me, participantList, roomPhase, broadcastRoom, readyPlayers]);

  useEffect(() => {
    if (!me || me.role !== "OWNER") return;
    if (roomPhase === "playing" && hadOpponentRef.current && roster.seat2 === null) {
      broadcastRoom(readyPlayers, "paused");
    } else if (roomPhase === "paused" && roster.seat2 !== null) {
      broadcastRoom(readyPlayers, "playing");
    }
  }, [me, roomPhase, roster.seat2, broadcastRoom, readyPlayers]);

  useEffect(() => {
    if (!me || me.role === "OWNER") return;
    if (roomPhase === "playing" && roster.hostMissing) {
      useFree4TalkStore.getState().setRoomPhase("paused");
    }
  }, [me, roomPhase, roster.hostMissing]);

  useEffect(() => {
    if (isReady) return;
    const retry = window.setInterval(() => {
      if (!useFree4TalkStore.getState().isReady) free4TalkRef.current?.sendReady();
    }, 3000);
    return () => window.clearInterval(retry);
  }, [isReady]);

  const toggleMyReady = (): void => {
    if (!me) return;
    if (me.role === "OWNER") {
      const next = new Set(roomRef.current.readyPlayers);
      if (next.has(me.id)) next.delete(me.id);
      else next.add(me.id);
      broadcastRoom(next, roomRef.current.roomPhase);
    } else {
      sendActionToOwner({ type: "READY" });
    }
  };

  const startReason = isOwner
    ? startBlockedReason(roster, true, roomPhase)
    : null;

  if (!me) {
    return (
      <div className="lobby connecting">
        <p className="eyebrow">Free4Talk · multiplayer</p>
        <h1 className="lobby-title">Connecting to the room…</h1>
        <p className="lobby-tag">Waiting for the host to send your participant details.</p>
      </div>
    );
  }

  if (roomPhase === "lobby") {
    return (
      <Lobby
        me={me}
        roster={roster}
        isOwner={isOwner}
        best={best}
        canStart={canStart(roster, isOwner, "lobby")}
        startReason={startReason}
        onToggleReady={toggleMyReady}
        onStart={startGame}
      />
    );
  }

  return (
    <>
      <Game
        ref={gameRef}
        me={me}
        roster={roster}
        roomPhase={roomPhase === "paused" ? "paused" : "playing"}
        isOwner={isOwner}
        epoch={epoch}
        stateRef={stateRef}
        boardRef={boardRef}
        sendAction={sendActionToOwner}
        onPublish={onPublish}
        onPublishLive={onPublishLive}
        snapshotsRef={snapshotsRef}
        lastFullRef={lastFullRef}
        onLeave={toLobby}
        onRestart={restartGame}
      />
      <div className="footer">Made by Aurtho · v1.3.0</div>
    </>
  );
}

export default App;