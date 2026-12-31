import { useEffect, useRef } from "react";
import "./App.css";
import Game from "./components/Game";
import {
  useFree4TalkStore,
  type Free4TalkDisplayMode,
  type Free4TalkParticipant,
} from "./store/free4talkStore";
import { useGameStore } from "./store/gameStore";

type Free4TalkEvent<T> = CustomEvent<{ from: string; data: T }>;

function App() {
  const free4TalkRef = useRef<ReturnType<typeof window.Free4Talk> | null>(null);
  const best = useGameStore((state) => state.best);
  const displayMode = useFree4TalkStore((state) => state.displayMode);
  const gamePhase = useFree4TalkStore((state) => state.gamePhase);
  const readyPlayers = useFree4TalkStore((state) => state.readyPlayers);

  useEffect(() => {
    // Sync game best score to Free4Talk store
    useFree4TalkStore.getState().setMyBestScore(best);
  }, [best]);

  useEffect(() => {
    // The app must be silent while the room window is minimized.
    if (displayMode === "MINIMIZED") {
      useGameStore.getState().setMuted(true);
    }
  }, [displayMode]);

  useEffect(() => {
    // Free4Talk integration
    const free4Talk =
      free4TalkRef.current ?? (free4TalkRef.current = window.Free4Talk());

    const unregister = () => {
      window.removeEventListener("free4talk:me", onMe);
      window.removeEventListener(
        "free4talk:participant-list",
        onParticipantList,
      );
      window.removeEventListener("free4talk:display-mode", onDisplayMode);
      window.removeEventListener("free4talk:ready", onReady);
      window.removeEventListener("free4talk:message", onMessage);
    };

    const onMe = (event: Event) => {
      const { from, data: me } = (event as Free4TalkEvent<Free4TalkParticipant>)
        .detail;
      useFree4TalkStore.getState().setMe(me);
      console.info("FROM", from, "me", me);
    };

    const onParticipantList = (event: Event) => {
      const { from, data: participantList } = (
        event as Free4TalkEvent<Free4TalkParticipant[]>
      ).detail;
      useFree4TalkStore.getState().setParticipantList(participantList);
      console.info("FROM", from, "participantList", participantList);
    };

    const onDisplayMode = (event: Event) => {
      const { from, data: displayMode } = (
        event as Free4TalkEvent<Free4TalkDisplayMode>
      ).detail;
      useFree4TalkStore.getState().setDisplayMode(displayMode);
      console.info("FROM", from, "display-mode", displayMode);
    };

    const onReady = (event: Event) => {
      const detail = (event as Free4TalkEvent<unknown>).detail;
      useFree4TalkStore.getState().setReady(true);
      console.info("FREE4TALK READY", detail);
    };

    const onMessage = (event: Event) => {
      const { from, data: message } = (event as Free4TalkEvent<string>).detail;
      console.info("MESSAGE from", from, ":", message);
      // Handle multiplayer game state messages
      if (message.startsWith("game-state:")) {
        // TODO: deserialize and sync game state
        console.info("Received game state sync from", from);
      }
    };

    window.addEventListener("free4talk:me", onMe);
    window.addEventListener("free4talk:participant-list", onParticipantList);
    window.addEventListener("free4talk:display-mode", onDisplayMode);
    window.addEventListener("free4talk:ready", onReady);
    window.addEventListener("free4talk:message", onMessage);

    // Send ready after a short delay to allow Free4Talk to initialize
    const timeoutId = setTimeout(() => {
      free4Talk.sendReady();
    }, 1000);

    return () => {
      clearTimeout(timeoutId);
      unregister();
    };
  }, []);

  // If in lobby phase, show lobby; otherwise show game
  const participantList = useFree4TalkStore((state) => state.participantList);
  const me = useFree4TalkStore((state) => state.me);
  if (gamePhase === "lobby") {
    return (
      <div className="wrap">
        <h2>Breakout Multiplayer Lobby</h2>
        <p>Participants in the room:</p>
        <ul>
            {participantList.map((p) => (
              <li key={p.id} style={{ marginBottom: "8px" }}>
                <iframe
                  src={`https://www.free4talk.com/external-app-client.html?type=avatar&id=${p.id}`}
                  sandbox="allow-scripts allow-same-origin"
                  style={{ border: "none", background: "transparent", width: "24px", height: "24px", verticalAlign: "middle" }}
                  title="avatar"
                />
                <iframe
                  src={`https://www.free4talk.com/external-app-client.html?type=name&id=${p.id}`}
                  sandbox="allow-scripts allow-same-origin"
                  style={{ border: "none", background: "transparent", verticalAlign: "middle", marginLeft: "8px" }}
                  title="name"
                />
                {" "}({p.role})
              </li>
            ))}
        </ul>
        {me?.role === "OWNER" && (
          <div>
            {readyPlayers.size > 0 && <p>Players ready: {readyPlayers.size}</p>}
            <button
              onClick={() =>
                useFree4TalkStore.getState().setGamePhase("playing")
              }
              disabled={readyPlayers.size < 2}
            >
              START GAME ({readyPlayers.size} players)
            </button>
          </div>
        )}
      </div>
    );
  }

  return (
    <>
      <main>
        <Game />
      </main>
      <div className="footer">Made by Aurtho · v1.1.0</div>
    </>
  );
}

export default App;
