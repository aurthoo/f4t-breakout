import {
  type Ball,
  type Brick,
  type BreakoutEvent,
  type GamePhase,
  type GameResult,
  type Paddle,
  type Seat,
  paddleBounds,
} from "./breakout";

export const MESSAGE_PREFIX = "game:";
export const MESSAGE_VERSION = 1;

export type PlayerRole = "OWNER" | "GUEST";
export type RoomPhase = "lobby" | "playing" | "over" | "paused";

export interface Participant {
  id: string;
  role: PlayerRole;
}

export interface RosterPlayer {
  id: string;
  role: PlayerRole;
  ready: boolean;
  seat: number | null;
}

export interface Roster {
  players: RosterPlayer[];
  hostMissing: boolean;
  seat1: string | null;
  seat2: string | null;
}

export type GameResultPayload = GameResult;

export interface StateMessage {
  kind: "STATE";
  v: typeof MESSAGE_VERSION;
  epoch: number;
  rev: number;
  phase: GamePhase;
  paddles: [Paddle, Paddle];
  balls: [Ball, Ball];
  scores: [number, number];
  lives: [number, number];
  level: number;
  best: number;
  result: GameResultPayload | null;
  events: BreakoutEvent[];
  boardRev: number;
  board?: Brick[];
}

export interface BoardMessage {
  kind: "BOARD";
  v: typeof MESSAGE_VERSION;
  epoch: number;
  rev: number;
  level: number;
  bricks: Brick[];
}

export interface RoomMessage {
  kind: "ROOM";
  v: typeof MESSAGE_VERSION;
  epoch: number;
  rev: number;
  phase: RoomPhase;
  players: RosterPlayer[];
}

export interface RequestMessage {
  kind: "REQUEST";
  v: typeof MESSAGE_VERSION;
  epoch: number;
}

export type ActionType =
  | "READY"
  | "START"
  | "CONTINUE"
  | "RESTART"
  | "LOBBY"
  | "MOVE"
  | "LAUNCH";

export interface ActionMessage {
  kind: "ACTION";
  v: typeof MESSAGE_VERSION;
  epoch: number;
  type: ActionType;
  x?: number;
  seat?: Seat;
}

export type AppMessage =
  | StateMessage
  | BoardMessage
  | RoomMessage
  | RequestMessage
  | ActionMessage;

const GAME_PHASES: GamePhase[] = ["ready", "serve", "playing", "levelup", "over"];
const ROOM_PHASES: RoomPhase[] = ["lobby", "playing", "over", "paused"];
const ROLES: PlayerRole[] = ["OWNER", "GUEST"];
const ACTION_TYPES: ActionType[] = [
  "READY",
  "START",
  "CONTINUE",
  "RESTART",
  "LOBBY",
  "MOVE",
  "LAUNCH",
];
const EVENT_TYPES: BreakoutEvent["type"][] = [
  "paddle",
  "wall",
  "brick",
  "lose",
  "level",
  "over",
];

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isInt = (
  value: unknown,
  min = Number.NEGATIVE_INFINITY,
): value is number =>
  typeof value === "number" && Number.isInteger(value) && value >= min;

const isFinite = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value);

const isValidResult = (value: unknown): value is GameResult => {
  if (!isRecord(value)) return false;
  const scores = value.scores;
  const lives = value.lives;
  const medals = value.medals;
  return (
    Array.isArray(scores) &&
    scores.length === 2 &&
    scores.every((score) => isInt(score, 0)) &&
    Array.isArray(lives) &&
    lives.length === 2 &&
    lives.every((life) => isInt(life, 0) && life <= 3) &&
    (value.winner === 1 || value.winner === 2 || value.winner === "draw") &&
    isInt(value.level, 1) &&
    isInt(value.best, 0) &&
    typeof value.isRecord === "boolean" &&
    Array.isArray(medals) &&
    medals.length === 2 &&
    medals.every((medal) => typeof medal === "string")
  );
};

const isValidPaddle = (value: unknown): value is Paddle => {
  if (!isRecord(value)) return false;
  if (value.seat !== 1 && value.seat !== 2) return false;
  return (
    isFinite(value.x) &&
    isFinite(value.vx) &&
    value.x >= paddleBounds(value.seat).min - 0.5 &&
    value.x <= paddleBounds(value.seat).max + 0.5
  );
};

const isValidBall = (value: unknown): value is Ball => {
  if (!isRecord(value)) return false;
  if (value.seat !== 1 && value.seat !== 2) return false;
  return (
    isFinite(value.x) &&
    isFinite(value.y) &&
    isFinite(value.vx) &&
    isFinite(value.vy) &&
    isFinite(value.speed) &&
    value.speed > 0 &&
    typeof value.active === "boolean"
  );
};

const isValidBrick = (value: unknown): value is Brick => {
  if (!isRecord(value)) return false;
  return (
    isFinite(value.x) &&
    isFinite(value.y) &&
    isFinite(value.w) &&
    isFinite(value.h) &&
    value.w > 0 &&
    value.h > 0 &&
    typeof value.alive === "boolean" &&
    isInt(value.row, 0)
  );
};

const isValidBoard = (value: unknown): value is Brick[] => {
  if (!Array.isArray(value) || value.length > 64) return false;
  return value.every(isValidBrick);
};

const isValidEvent = (value: unknown): value is BreakoutEvent => {
  if (!isRecord(value)) return false;
  if (!isEnum(value.type, EVENT_TYPES)) return false;
  if (value.row !== undefined && (!isInt(value.row, 0) || value.row > 4))
    return false;
  if (value.seat !== undefined && value.seat !== 1 && value.seat !== 2)
    return false;
  return true;
};

const isEnum = <T extends string>(value: unknown, allowed: T[]): value is T =>
  typeof value === "string" && (allowed as string[]).includes(value);

export function isValidState(value: unknown): value is StateMessage {
  if (!isRecord(value)) return false;
  if (value.v !== MESSAGE_VERSION || !isEnum(value.kind, ["STATE"])) return false;
  if (!isInt(value.epoch) || !isInt(value.rev)) return false;
  if (!isEnum(value.phase, GAME_PHASES)) return false;

  const paddles = value.paddles;
  if (!Array.isArray(paddles) || paddles.length !== 2) return false;
  const [paddle1, paddle2] = paddles;
  if (!isValidPaddle(paddle1) || !isValidPaddle(paddle2)) return false;
  if (paddle1.seat !== 1 || paddle2.seat !== 2) return false;

  const balls = value.balls;
  if (!Array.isArray(balls) || balls.length !== 2) return false;
  const [ball1, ball2] = balls;
  if (!isValidBall(ball1) || !isValidBall(ball2)) return false;
  if (ball1.seat !== 1 || ball2.seat !== 2) return false;

  const scores = value.scores;
  if (
    !Array.isArray(scores) ||
    scores.length !== 2 ||
    !scores.every((score) => isInt(score, 0))
  )
    return false;

  const lives = value.lives;
  if (
    !Array.isArray(lives) ||
    lives.length !== 2 ||
    !lives.every((life) => isInt(life, 0) && life <= 3)
  )
    return false;

  if (!isInt(value.level, 1) || !isInt(value.best, 0)) return false;
  if (lives.some((life) => life === 0) && value.phase !== "over") {
    return false;
  }
  if (value.result !== null && !isValidResult(value.result)) return false;
  if (value.phase === "over" && value.result === null) return false;
  if (!Array.isArray(value.events) || !value.events.every(isValidEvent))
    return false;
  if (!isInt(value.boardRev)) return false;
  if (value.board !== undefined && !isValidBoard(value.board)) return false;
  return true;
}

export function isValidBoardMessage(value: unknown): value is BoardMessage {
  if (!isRecord(value)) return false;
  return (
    value.v === MESSAGE_VERSION &&
    value.kind === "BOARD" &&
    isInt(value.epoch) &&
    isInt(value.rev) &&
    isInt(value.level, 1) &&
    isValidBoard(value.bricks)
  );
}

export function isValidRoom(value: unknown): value is RoomMessage {
  if (!isRecord(value)) return false;
  if (
    value.v !== MESSAGE_VERSION ||
    value.kind !== "ROOM" ||
    !isInt(value.epoch) ||
    !isInt(value.rev) ||
    !isEnum(value.phase, ROOM_PHASES)
  )
    return false;
  if (!Array.isArray(value.players) || value.players.length < 1 || value.players.length > 8)
    return false;
  const ids = new Set<string>();
  return value.players.every((player) => {
    if (!isRecord(player)) return false;
    if (
      typeof player.id !== "string" ||
      player.id.length === 0 ||
      !isEnum(player.role, ROLES) ||
      typeof player.ready !== "boolean" ||
      (player.seat !== null && player.seat !== 1 && player.seat !== 2)
    )
      return false;
    if (ids.has(player.id)) return false;
    ids.add(player.id);
    return true;
  });
}

export function isValidAction(value: unknown): value is ActionMessage {
  if (!isRecord(value)) return false;
  if (
    value.v !== MESSAGE_VERSION ||
    value.kind !== "ACTION" ||
    !isInt(value.epoch) ||
    !isEnum(value.type, ACTION_TYPES)
  )
    return false;

  if (value.type === "MOVE" || value.type === "LAUNCH") {
    if (value.seat !== 1 && value.seat !== 2) return false;
    if (value.type === "MOVE" && !isFinite(value.x)) return false;
  } else if (
    value.seat !== undefined &&
    value.seat !== 1 &&
    value.seat !== 2
  ) {
    return false;
  }
  return true;
}

export function isValidRequest(value: unknown): value is RequestMessage {
  return (
    isRecord(value) &&
    value.v === MESSAGE_VERSION &&
    value.kind === "REQUEST" &&
    isInt(value.epoch)
  );
}

export function parseAppMessage(raw: string): AppMessage | null {
  if (typeof raw !== "string" || !raw.startsWith(MESSAGE_PREFIX)) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw.slice(MESSAGE_PREFIX.length));
  } catch {
    return null;
  }
  if (isValidState(parsed)) return parsed;
  if (isValidBoardMessage(parsed)) return parsed;
  if (isValidRoom(parsed)) return parsed;
  if (isValidAction(parsed)) return parsed;
  if (isValidRequest(parsed)) return parsed;
  return null;
}

export function encodeMessage(message: AppMessage): string {
  return `${MESSAGE_PREFIX}${JSON.stringify(message)}`;
}

export function encodeAction(
  epoch: number,
  type: ActionType,
  x?: number,
  seat?: Seat,
): string {
  return encodeMessage({
    kind: "ACTION",
    v: MESSAGE_VERSION,
    epoch,
    type,
    x,
    ...(seat !== undefined ? { seat } : {}),
  });
}

/** Accept a higher epoch, or the same epoch with a strictly higher revision. */
export function isNewer(
  current: { epoch: number; rev: number } | null,
  incoming: { epoch: number; rev: number },
): boolean {
  if (!current) return true;
  if (incoming.epoch > current.epoch) return true;
  if (incoming.epoch < current.epoch) return false;
  return incoming.rev > current.rev;
}

export function buildRoster(
  me: Participant,
  remote: Participant[],
  readyIds: Set<string>,
): Roster {
  const byId = new Map<string, Participant>();
  byId.set(me.id, me);
  for (const participant of remote) {
    if (!byId.has(participant.id)) byId.set(participant.id, participant);
  }

  const owner = [...byId.values()].find((p) => p.role === "OWNER") ?? null;
  const hostMissing = me.role === "GUEST" && owner === null;

  const ordered: Participant[] = [];
  if (owner) ordered.push(owner);
  if (me.role === "GUEST") ordered.push(me);
  for (const participant of byId.values()) {
    if (participant.role === "GUEST" && participant.id !== me.id) {
      ordered.push(participant);
    }
  }

  const players: RosterPlayer[] = [];
  let seat2Taken = false;

  for (const participant of ordered) {
    let seat: number | null = null;
    if (owner && participant.role === "OWNER") seat = 1;
    else if (owner && participant.role === "GUEST" && !seat2Taken) {
      seat = 2;
      seat2Taken = true;
    }
    players.push({
      id: participant.id,
      role: participant.role,
      ready: readyIds.has(participant.id),
      seat,
    });
  }

  const seat1 = players.find((p) => p.seat === 1)?.id ?? null;
  const seat2 = players.find((p) => p.seat === 2)?.id ?? null;

  return { players, hostMissing, seat1, seat2 };
}

export function canStart(roster: Roster, isOwner: boolean, phase: RoomPhase): boolean {
  if (!isOwner || phase !== "lobby" || roster.hostMissing) return false;
  const player1 = roster.players.find((p) => p.seat === 1);
  const player2 = roster.players.find((p) => p.seat === 2);
  if (!player1 || !player1.ready) return false;
  if (!player2) return true;
  return player2.ready;
}

export function startBlockedReason(
  roster: Roster,
  isOwner: boolean,
  phase: RoomPhase,
): string | null {
  if (!isOwner) return "Waiting for the host to start";
  if (phase !== "lobby") return "The game has already started";
  if (roster.hostMissing) return "The host left the room";
  const player1 = roster.players.find((p) => p.seat === 1);
  const player2 = roster.players.find((p) => p.seat === 2);
  if (player1 && !player1.ready) return "Ready up to start";
  if (!player2) return null;
  if (!player2.ready) return "Waiting for your opponent to ready up";
  return null;
}

export function opponentId(roster: Roster): string | null {
  return roster.seat2;
}

export function spectatorIds(roster: Roster): string[] {
  return roster.players.filter((p) => p.seat === null).map((p) => p.id);
}