import type { Participant, Roster } from "../utils/protocol";
import { profileUrl, shortId } from "../utils/profile";

interface PlayerCardProps {
  player: Participant & { ready: boolean; seat: number | null };
  you: boolean;
  roleLabel: string;
  hint: string;
  canToggleReady: boolean;
  onToggleReady: () => void;
}

function PlayerCard({
  player,
  you,
  roleLabel,
  hint,
  canToggleReady,
  onToggleReady,
}: PlayerCardProps) {
  return (
    <section
      className={`player-card${you ? " is-you" : ""}`}
      aria-label={`Seat ${player.seat ?? "-"}`}
    >
      <header className="player-head">
        <span
          className={`role-badge${player.role === "OWNER" ? " owner" : ""}`}
        >
          {roleLabel}
        </span>
        <span className={`ready-pill${player.ready ? " ready" : ""}`}>
          {player.ready ? "Ready" : "Not ready"}
        </span>
      </header>

      <div className="player-id">
        <span className="avatar" aria-hidden="true">
          <span className="avatar-fallback">
            {shortId(player.id).slice(0, 2).toUpperCase()}
          </span>
          <iframe
            src={profileUrl("avatar", player.id)}
            title={`${shortId(player.id)} avatar`}
            sandbox="allow-scripts allow-same-origin"
            loading="lazy"
          />
        </span>
        <span className="names">
          <span className="name-frame">
            <iframe
              src={profileUrl("name", player.id)}
              title={`${shortId(player.id)} name`}
              sandbox="allow-scripts allow-same-origin"
              loading="lazy"
            />
          </span>
          <span className="name-fallback">Guest {shortId(player.id)}</span>
        </span>
      </div>

      {canToggleReady ? (
        <button
          type="button"
          className={`btn-ready${player.ready ? " is-ready" : ""}`}
          aria-pressed={player.ready}
          onClick={onToggleReady}
        >
          {player.ready ? "Clear ready" : "I'm ready"}
        </button>
      ) : (
        <span className="card-hint">{hint}</span>
      )}
    </section>
  );
}

interface LobbyProps {
  me: Participant;
  roster: Roster;
  isOwner: boolean;
  best: number;
  canStart: boolean;
  startReason: string | null;
  onToggleReady: () => void;
  onStart: () => void;
}

export function Lobby({
  me,
  roster,
  isOwner,
  best,
  canStart,
  startReason,
  onToggleReady,
  onStart,
}: LobbyProps) {
  const self = roster.players.find((p) => p.id === me.id);
  const seat1 = roster.seat1
    ? roster.players.find((p) => p.id === roster.seat1)
    : null;
  const seat2 = roster.seat2
    ? roster.players.find((p) => p.id === roster.seat2)
    : null;
  const spectators = roster.players.filter(
    (p) => p.seat === null && p.id !== me.id,
  );
  const readyCount = roster.players.filter((p) => p.ready).length;
  const solo = isOwner && !roster.seat2;
  const showSelfSpectator = roster.hostMissing && !seat1 && !seat2;

  const status = roster.hostMissing
    ? "The host left the room"
    : isOwner
      ? seat2
        ? self?.ready && seat2.ready
          ? "Both ready — starting soon"
          : self?.ready
            ? "You're ready · waiting for your opponent"
            : "Ready up to start"
        : "Solo · ready up to start"
      : self?.ready
        ? "You're ready · waiting for the host"
        : "Ready up, then wait for the host";

  return (
    <div className="lobby">
      <header className="lobby-head">
        {/* <div>
          <p className="eyebrow">Free4Talk · multiplayer</p>
          <h1 className="lobby-title">Breakout</h1>
          <p className="lobby-tag">
            One shared board, two paddles. Ready up, then the host starts.
          </p>
        </div> */}
        <div className="best-chip" aria-label={`Best score ${best}`}>
          <small>BEST</small>
          <strong>{best > 0 ? best : "—"}</strong>
        </div>
      </header>

      {roster.hostMissing && (
        <p className="banner banner-warn" role="alert">
          The host left the room. Ask them to reopen the app — a new host starts
          a fresh lobby.
        </p>
      )}

      <p className="lobby-status" role="status">
        <span
          className={`status-dot${canStart ? " live" : ""}`}
          aria-hidden="true"
        />
        {status}
      </p>

      <div className="lobby-grid">
        {showSelfSpectator && self ? (
          <PlayerCard
            player={self}
            you
            roleLabel="Spectator"
            hint="The host left · you can keep watching"
            canToggleReady={false}
            onToggleReady={onToggleReady}
          />
        ) : (
          <>
            {seat1 ? (
              <PlayerCard
                player={seat1}
                you={seat1.id === me.id}
                roleLabel={
                  seat1.role === "OWNER"
                    ? seat1.id === me.id
                      ? "You · host"
                      : "Host"
                    : seat1.id === me.id
                      ? "You · player"
                      : "Player"
                }
                hint={
                  seat1.id === me.id
                    ? ""
                    : seat1.ready
                      ? "Opponent · ready"
                      : "Waiting for the host to ready up"
                }
                canToggleReady={seat1.id === me.id && !roster.hostMissing}
                onToggleReady={onToggleReady}
              />
            ) : (
              <div className="player-card empty-slot">
                <header className="player-head">
                  <span className="role-badge">Host</span>
                  <span className="ready-pill">Waiting</span>
                </header>
                <div className="player-id">
                  <span className="avatar placeholder" aria-hidden="true">
                    +
                  </span>
                  <span className="names">
                    <span className="name-frame empty">
                      {roster.hostMissing
                        ? "The host left the room"
                        : "Waiting for the host…"}
                    </span>
                  </span>
                </div>
                <span className="card-hint">
                  {roster.hostMissing
                    ? "Ask them to reopen the app."
                    : "The host opens the lobby and starts the round."}
                </span>
              </div>
            )}

            {seat2 ? (
              <PlayerCard
                player={seat2}
                you={seat2.id === me.id}
                roleLabel={seat2.id === me.id ? "You · player" : "Opponent"}
                hint={
                  seat2.id === me.id
                    ? ""
                    : seat2.ready
                      ? "Opponent · ready"
                      : "Waiting for them to ready up"
                }
                canToggleReady={seat2.id === me.id && !roster.hostMissing}
                onToggleReady={onToggleReady}
              />
            ) : (
              <div className="player-card empty-slot">
                <header className="player-head">
                  <span className="role-badge">Opponent</span>
                  <span className="ready-pill">Waiting</span>
                </header>
                <div className="player-id">
                  <span className="avatar placeholder" aria-hidden="true">
                    +
                  </span>
                  <span className="names">
                    <span className="name-frame empty">
                      Waiting for a player to join…
                    </span>
                  </span>
                </div>
                <span className="card-hint">
                  {isOwner
                    ? "Share the room link so a friend can join."
                    : "The host is waiting for an opponent."}
                </span>
              </div>
            )}
          </>
        )}
      </div>

      {spectators.length > 0 && (
        <div className="spectators">
          <span className="spectators-label">Spectating</span>
          {spectators.map((p) => (
            <span key={p.id} className="spectator">
              <iframe
                src={profileUrl("avatar", p.id)}
                title={`${shortId(p.id)} avatar`}
                sandbox="allow-scripts allow-same-origin"
                loading="lazy"
              />
              {shortId(p.id)}
            </span>
          ))}
        </div>
      )}

      <div className="lobby-actions">
        {isOwner ? (
          <button
            type="button"
            className="btn-start"
            onClick={onStart}
            disabled={!canStart}
            aria-describedby={startReason ? "start-reason" : undefined}
          >
            {canStart ? (solo ? "Start solo" : "Start game") : "Start game"}
            <span className="start-count">
              {readyCount}/{roster.seat2 ? 2 : 1} ready
            </span>
          </button>
        ) : (
          <p className="waiting-card">
            <span className="spinner" aria-hidden="true" />
            Waiting for the host to start…
          </p>
        )}
      </div>

      {startReason && (
        <p id="start-reason" className="start-reason">
          {startReason}
        </p>
      )}

      <footer className="lobby-footer">
        <span>Move: your paddle (mouse / touch / arrow keys)</span>
        <span>Launch: your ball — click or SPACE</span>
        <span>One shared board, two paddles, two balls. Each player launches their own ball.</span>
        <span className="lobby-version">v1.3.0</span>
      </footer>
    </div>
  );
}
