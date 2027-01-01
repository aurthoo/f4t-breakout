import type { Ball, Brick, Paddle } from "./breakout";
import type { StateMessage } from "./protocol";

export interface GuestSnapshot {
  state: StateMessage;
  receivedAt: number;
}

export const MAX_GUEST_SNAPSHOTS = 120;
export const GUEST_SNAPSHOT_TTL_MS = 1000;
export const GUEST_RENDER_DELAY_MS = 48;

/**
 * Keep a small ring of authoritative guest snapshots. The owner remains the
 * only simulator; this buffer exists purely so the guest can render between
 * packets instead of snapping to every arrival.
 */
export function pushGuestSnapshot(
  buffer: GuestSnapshot[],
  state: StateMessage,
  receivedAt = performance.now(),
): void {
  buffer.push({ state, receivedAt });
  const cutoff = receivedAt - GUEST_SNAPSHOT_TTL_MS;
  while (
    buffer.length > 2 &&
    (buffer[0].receivedAt < cutoff || buffer.length > MAX_GUEST_SNAPSHOTS)
  ) {
    buffer.shift();
  }
}

function interpolate(from: number, to: number, amount: number): number {
  return from + (to - from) * amount;
}

function interpolatePaddle(from: Paddle, to: Paddle, amount: number): Paddle {
  return {
    seat: from.seat,
    x: interpolate(from.x, to.x, amount),
    vx: interpolate(from.vx, to.vx, amount),
  };
}

function interpolateBall(from: Ball, to: Ball, amount: number): Ball {
  return {
    seat: from.seat,
    x: interpolate(from.x, to.x, amount),
    y: interpolate(from.y, to.y, amount),
    vx: interpolate(from.vx, to.vx, amount),
    vy: interpolate(from.vy, to.vy, amount),
    speed: interpolate(from.speed, to.speed, amount),
    active: to.active,
  };
}

function canInterpolate(
  before: StateMessage,
  after: StateMessage,
  latest: StateMessage,
): boolean {
  if (
    before.epoch !== latest.epoch ||
    after.epoch !== latest.epoch ||
    before.boardRev !== latest.boardRev ||
    after.boardRev !== latest.boardRev ||
    before.level !== latest.level ||
    after.level !== latest.level ||
    before.phase !== latest.phase ||
    after.phase !== latest.phase
  ) {
    return false;
  }
  if (
    before.paddles[0].seat !== after.paddles[0].seat ||
    before.paddles[1].seat !== after.paddles[1].seat ||
    before.balls[0].seat !== after.balls[0].seat ||
    before.balls[1].seat !== after.balls[1].seat
  ) {
    return false;
  }
  // A launch/loss/reset changes active without changing boardRev/level/phase in
  // every edge case; never interpolate across an active toggle.
  return (
    before.balls[0].active === after.balls[0].active &&
    before.balls[1].active === after.balls[1].active
  );
}

/**
 * Build the state the guest should draw now. Discrete values (scores, lives,
 * level, result, board) come from the newest authoritative message; continuous
 * positions are interpolated between the snapshots around the render delay.
 * The caller applies discrete events separately from the newest full state.
 */
export function sampleGuestState(
  buffer: GuestSnapshot[],
  latest: StateMessage,
  lastFull: StateMessage | null,
  board: Brick[] | null,
  now: number,
): StateMessage {
  if (!latest) return latest;

  const target = now - GUEST_RENDER_DELAY_MS;
  let before: GuestSnapshot | undefined;
  let after: GuestSnapshot | undefined;

  for (const snapshot of buffer) {
    if (snapshot.state.epoch !== latest.epoch) continue;
    if (snapshot.receivedAt <= target) before = snapshot;
    if (snapshot.receivedAt >= target) {
      after = snapshot;
      break;
    }
  }

  const duration = after && before ? after.receivedAt - before.receivedAt : 0;
  const usable =
    Boolean(before && after && before !== after && duration > 0 &&
      canInterpolate(before.state, after.state, latest));
  const amount = usable
    ? Math.min(1, Math.max(0, (target - before!.receivedAt) / duration))
    : 1;
  const from = usable ? before!.state : latest;
  const to = usable ? after!.state : latest;
  const renderBoard = lastFull?.board ?? board ?? latest.board;

  return {
    ...latest,
    paddles: usable
      ? [
          interpolatePaddle(from.paddles[0], to.paddles[0], amount),
          interpolatePaddle(from.paddles[1], to.paddles[1], amount),
        ]
      : [latest.paddles[0], latest.paddles[1]],
    balls: usable
      ? [
          interpolateBall(from.balls[0], to.balls[0], amount),
          interpolateBall(from.balls[1], to.balls[1], amount),
        ]
      : [latest.balls[0], latest.balls[1]],
    scores: [latest.scores[0], latest.scores[1]],
    lives: [latest.lives[0], latest.lives[1]],
    level: latest.level,
    best: latest.best,
    result: latest.result ?? lastFull?.result ?? null,
    events: [],
    boardRev: latest.boardRev,
    ...(renderBoard ? { board: renderBoard } : {}),
  };
}