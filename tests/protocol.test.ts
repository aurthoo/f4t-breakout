import { describe, expect, test } from "vitest";
import type { Ball, Paddle } from "../src/utils/breakout";
import {
  buildRoster,
  canStart,
  encodeAction,
  isNewer,
  parseAppMessage,
  startBlockedReason,
  type Participant,
  type StateMessage,
} from "../src/utils/protocol";

const owner: Participant = { id: "owner-1", role: "OWNER" };
const guest: Participant = { id: "guest-2", role: "GUEST" };
const third: Participant = { id: "guest-3", role: "GUEST" };

const paddle = (seat: 1 | 2, overrides: Partial<Paddle> = {}): Paddle => ({
  seat,
  x: seat === 1 ? 100 : 300,
  vx: 0,
  ...overrides,
});

const ball = (seat: 1 | 2, overrides: Partial<Ball> = {}): Ball => ({
  seat,
  x: 200,
  y: 560,
  vx: 0,
  vy: 0,
  speed: 4.6,
  active: false,
  ...overrides,
});

const state = (overrides: Partial<StateMessage> = {}): StateMessage => ({
  kind: "STATE",
  v: 1,
  epoch: 1,
  rev: 3,
  phase: "serve",
  paddles: [paddle(1), paddle(2)],
  balls: [ball(1), ball(2)],
  scores: [0, 0],
  lives: [3, 3],
  level: 1,
  best: 0,
  result: null,
  events: [],
  boardRev: 1,
  ...overrides,
});

describe("buildRoster", () => {
  test("gives the owner seat 1 and the first guest seat 2", () => {
    const roster = buildRoster(owner, [guest], new Set(["owner-1", "guest-2"]));

    expect(roster.hostMissing).toBe(false);
    expect(roster.seat1).toBe("owner-1");
    expect(roster.seat2).toBe("guest-2");
    expect(roster.players).toEqual([
      { id: "owner-1", role: "OWNER", ready: true, seat: 1 },
      { id: "guest-2", role: "GUEST", ready: true, seat: 2 },
    ]);
  });

  test("synthesises the local guest into seat 2 without waiting for a roster event", () => {
    const roster = buildRoster(guest, [owner], new Set(["guest-2"]));

    expect(roster.hostMissing).toBe(false);
    expect(roster.seat1).toBe("owner-1");
    expect(roster.seat2).toBe("guest-2");
    expect(roster.players.find((p) => p.id === "guest-2")?.ready).toBe(true);
  });

  test("marks the host missing when the owner is not in the roster", () => {
    const roster = buildRoster(guest, [], new Set(["guest-2"]));

    expect(roster.hostMissing).toBe(true);
    expect(roster.seat1).toBeNull();
    expect(roster.seat2).toBeNull();
  });

  test("extra guests become spectators instead of taking seat 2", () => {
    const roster = buildRoster(owner, [guest, third], new Set(["owner-1"]));

    expect(roster.seat2).toBe("guest-2");
    expect(roster.players.find((p) => p.id === "guest-3")?.seat).toBeNull();
  });

  test("keeps ready state per id when the roster is replaced", () => {
    const roster = buildRoster(owner, [guest], new Set(["guest-2"]));

    expect(roster.players.find((p) => p.id === "owner-1")?.ready).toBe(false);
    expect(roster.players.find((p) => p.id === "guest-2")?.ready).toBe(true);
  });
});

const readyRoster = buildRoster(
  owner,
  [guest],
  new Set(["owner-1", "guest-2"]),
);

describe("canStart", () => {
  test("owner can start when both seats are ready", () => {
    expect(canStart(readyRoster, true, "lobby")).toBe(true);
  });

  test("owner cannot start before both are ready", () => {
    const oneReady = buildRoster(owner, [guest], new Set(["owner-1"]));
    expect(canStart(oneReady, true, "lobby")).toBe(false);
  });

  test("owner can start solo", () => {
    const solo = buildRoster(owner, [], new Set(["owner-1"]));
    expect(canStart(solo, true, "lobby")).toBe(true);
  });

  test("non-owner cannot start and a non-lobby phase blocks", () => {
    expect(canStart(readyRoster, false, "lobby")).toBe(false);
    expect(canStart(readyRoster, true, "playing")).toBe(false);
  });

  test("a missing host blocks start", () => {
    const roster = buildRoster(guest, [], new Set(["guest-2"]));
    expect(canStart(roster, false, "lobby")).toBe(false);
  });
});

describe("startBlockedReason", () => {
  test("explains why the owner cannot start yet", () => {
    const notReady = buildRoster(owner, [guest], new Set(["owner-1"]));

    expect(startBlockedReason(notReady, true, "lobby")).toBe(
      "Waiting for your opponent to ready up",
    );
    expect(
      startBlockedReason(buildRoster(owner, [guest], new Set()), true, "lobby"),
    ).toBe("Ready up to start");
  });

  test("tells a guest to wait for the host", () => {
    expect(startBlockedReason(readyRosterOf(guest), false, "lobby")).toBe(
      "Waiting for the host to start",
    );
  });

  test("returns null when the owner can start", () => {
    expect(startBlockedReason(readyRoster, true, "lobby")).toBeNull();
  });
});

function readyRosterOf(participant: Participant): ReturnType<typeof buildRoster> {
  return buildRoster(participant, [owner], new Set([participant.id]));
}

describe("message validation", () => {
  test("accepts a well-formed state", () => {
    const raw = `game:${JSON.stringify(state())}`;
    expect({ raw, parsed: parseAppMessage(raw) }).toEqual({ raw, parsed: expect.anything() });
  });

  test("rejects malformed JSON, wrong versions and bad field types", () => {
    expect(parseAppMessage("not json")).toBeNull();
    expect(parseAppMessage("game:not json")).toBeNull();
    expect(parseAppMessage(`game:${JSON.stringify({ ...state(), v: 2 })}`)).toBeNull();
    expect(
      parseAppMessage(`game:${JSON.stringify({ ...state(), scores: [-1, 0] })}`),
    ).toBeNull();
    expect(
      parseAppMessage(`game:${JSON.stringify({ ...state(), lives: [0, 3] })}`),
    ).toBeNull();
    expect(
      parseAppMessage(
        `game:${JSON.stringify({ ...state(), paddles: [paddle(1, { x: -50 }), paddle(2)] })}`,
      ),
    ).toBeNull();
    expect(
      parseAppMessage(
        `game:${JSON.stringify({ ...state(), balls: [{ ...ball(1), speed: 0 }, ball(2)] })}`,
      ),
    ).toBeNull();
    expect(
      parseAppMessage(`game:${JSON.stringify({ ...state(), events: [{ type: "explosion" }] })}`),
    ).toBeNull();
  });

  test("requires a result payload once the round is over", () => {
    expect(
      parseAppMessage(`game:${JSON.stringify({ ...state(), phase: "over", result: null })}`),
    ).toBeNull();
    expect(
      parseAppMessage(
        `game:${JSON.stringify({
          ...state(),
          phase: "over",
          lives: [0, 3],
          result: {
            scores: [120, 80],
            lives: [0, 3],
            winner: 2,
            level: 2,
            best: 120,
            isRecord: true,
            medals: ["🥈", "🥇"],
          },
        })}`,
      ),
    ).not.toBeNull();
    expect(
      parseAppMessage(
        `game:${JSON.stringify({
          ...state(),
          phase: "over",
          lives: [0, 3],
          result: { score: 120, level: 2, best: 120, isRecord: true, medal: "🥇" },
        })}`,
      ),
    ).toBeNull();
  });

  test("rejects invalid boards and duplicate roster ids", () => {
    expect(
      parseAppMessage(
        `game:${JSON.stringify({
          ...state,
          board: [{ x: 0, y: 0, w: 0, h: 10, row: 0, alive: true }],
        })}`,
      ),
    ).toBeNull();

    const room = {
      kind: "ROOM",
      v: 1,
      epoch: 1,
      rev: 1,
      phase: "lobby",
      players: [
        { id: "a", role: "OWNER", ready: true, seat: 1 },
        { id: "a", role: "GUEST", ready: false, seat: 2 },
      ],
    };
    expect(parseAppMessage(`game:${JSON.stringify(room)}`)).toBeNull();
  });

  test("round-trips seat-aware actions and rejects moves without a seat", () => {
    const parsed = parseAppMessage(encodeAction(7, "MOVE", 123.5, 2));
    expect(parsed?.kind).toBe("ACTION");
    if (parsed?.kind !== "ACTION") throw new Error("expected an action");
    expect(parsed.type).toBe("MOVE");
    expect(parsed.seat).toBe(2);
    expect(parsed.x).toBe(123.5);

    expect(
      parseAppMessage(
        `game:${JSON.stringify({ kind: "ACTION", v: 1, epoch: 1, type: "MOVE", x: 123.5 })}`,
      ),
    ).toBeNull();
    expect(
      parseAppMessage(`game:${JSON.stringify({ kind: "ACTION", v: 1, epoch: 1, type: "LAUNCH" })}`),
    ).toBeNull();
    expect(
      parseAppMessage(
        `game:${JSON.stringify({ kind: "ACTION", v: 1, epoch: 1, type: "MOVE", x: 100, seat: 3 })}`,
      ),
    ).toBeNull();
    expect(
      parseAppMessage(`game:${JSON.stringify({ kind: "ACTION", v: 1, epoch: 1, type: "CONTINUE" })}`),
    ).not.toBeNull();
    expect(parseAppMessage("hello")).toBeNull();
  });
});

describe("isNewer", () => {
  test("accepts higher epochs and higher revisions in the same epoch", () => {
    expect(isNewer(null, { epoch: 1, rev: 1 })).toBe(true);
    expect(isNewer({ epoch: 2, rev: 1 }, { epoch: 3, rev: 1 })).toBe(true);
    expect(isNewer({ epoch: 2, rev: 5 }, { epoch: 2, rev: 6 })).toBe(true);
  });

  test("rejects equal, older and lower-epoch messages", () => {
    expect(isNewer({ epoch: 2, rev: 6 }, { epoch: 2, rev: 6 })).toBe(false);
    expect(isNewer({ epoch: 2, rev: 6 }, { epoch: 2, rev: 5 })).toBe(false);
    expect(isNewer({ epoch: 3, rev: 1 }, { epoch: 2, rev: 99 })).toBe(false);
  });
});