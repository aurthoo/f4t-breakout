import { describe, expect, it } from "vitest";
import type { Brick } from "../src/utils/breakout";
import type { StateMessage } from "../src/utils/protocol";
import {
  MAX_GUEST_SNAPSHOTS,
  pushGuestSnapshot,
  sampleGuestState,
} from "../src/utils/guestInterpolation";

const bricks = (): Brick[] => [
  { row: 0, x: 0, y: 0, w: 60, h: 22, alive: true },
  { row: 0, x: 65, y: 0, w: 60, h: 22, alive: false },
];

const state = (overrides: Partial<StateMessage> = {}): StateMessage => ({
  kind: "STATE",
  v: 1,
  epoch: 1,
  rev: 1,
  phase: "playing",
  paddles: [
    { seat: 1, x: 100, vx: 0 },
    { seat: 2, x: 300, vx: 0 },
  ],
  balls: [
    { seat: 1, x: 100, y: 300, vx: 1, vy: 0, speed: 300, active: true },
    { seat: 2, x: 300, y: 300, vx: 0, vy: 1, speed: 300, active: true },
  ],
  scores: [0, 0],
  lives: [3, 3],
  level: 1,
  best: 0,
  result: null,
  events: [],
  boardRev: 1,
  board: bricks(),
  ...overrides,
});

describe("guest snapshot interpolation", () => {
  it("keeps a bounded buffer and drops old snapshots", () => {
    const list: { state: StateMessage; receivedAt: number }[] = [];
    for (let index = 0; index < MAX_GUEST_SNAPSHOTS + 10; index += 1) {
      pushGuestSnapshot(list, state({ rev: index + 1 }), index);
    }
    expect(list.length).toBe(MAX_GUEST_SNAPSHOTS);

    for (let index = 0; index < 200; index += 1) {
      pushGuestSnapshot(list, state({ rev: 1000 + index }), 5000);
    }
    expect(list.length).toBeLessThanOrEqual(MAX_GUEST_SNAPSHOTS);
    expect(list[0].receivedAt).toBeGreaterThan(4000);
  });

  it("interpolates continuous motion between snapshots around the render delay", () => {
    const buffer: { state: StateMessage; receivedAt: number }[] = [];
    pushGuestSnapshot(buffer, state({ rev: 1, boardRev: 1, level: 1, phase: "playing", paddles: [{ seat: 1, x: 100, vx: 0 }, { seat: 2, x: 300, vx: 0 }] }), 1000);
    pushGuestSnapshot(buffer, state({ rev: 2, boardRev: 1, level: 1, phase: "playing", paddles: [{ seat: 1, x: 220, vx: 0 }, { seat: 2, x: 300, vx: 0 }] }), 1100);

    const latest = state({
      rev: 3,
      boardRev: 1,
      level: 1,
      phase: "playing",
      paddles: [
        { seat: 1, x: 240, vx: 0 },
        { seat: 2, x: 300, vx: 0 },
      ],
      scores: [10, 20],
    });
    const sampled = sampleGuestState(buffer, latest, null, null, 1148);
    console.log("DBG", JSON.stringify({ latest: { boardRev: latest.boardRev, level: latest.level, phase: latest.phase }, buffer: buffer.map((s) => ({ rev: s.state.rev, boardRev: s.state.boardRev, level: s.state.level, phase: s.state.phase, receivedAt: s.receivedAt })), sampled: { x: sampled.paddles[0].x, boardRev: sampled.boardRev, level: sampled.level, phase: sampled.phase } }));

    // Target is 1100ms; the latest discrete values come from rev 3 while the
    // paddle/ball positions are interpolated between rev 1 and rev 2.
    expect(sampled.paddles[0].x).toBeCloseTo(220, 5);
    expect(sampled.scores).toEqual([10, 20]);
    expect(sampled.events).toEqual([]);
  });

  it("snaps to the newest state when board/level/phase changes", () => {
    const buffer: { state: StateMessage; receivedAt: number }[] = [];
    pushGuestSnapshot(buffer, state({ rev: 1, boardRev: 1, level: 1 }), 1000);
    pushGuestSnapshot(buffer, state({ rev: 2, boardRev: 2, level: 1 }), 1100);

    const latest = state({
      rev: 3,
      boardRev: 2,
      level: 1,
      paddles: [
        { seat: 1, x: 500, vx: 0 },
        { seat: 2, x: 300, vx: 0 },
      ],
    });
    const sampled = sampleGuestState(buffer, latest, null, null, 1148);

    expect(sampled.paddles[0].x).toBe(500);
    expect(sampled.boardRev).toBe(2);
  });

  it("does not interpolate across a ball active toggle", () => {
    const buffer: { state: StateMessage; receivedAt: number }[] = [];
    pushGuestSnapshot(buffer, state({ rev: 1 }), 1000);
    pushGuestSnapshot(buffer, state({ rev: 2, balls: [{ seat: 1, x: 120, y: 300, vx: 0, vy: 0, speed: 0, active: false }, state().balls[1]] }), 1100);

    const latest = state({
      rev: 3,
      balls: [{ seat: 1, x: 150, y: 300, vx: 0, vy: 0, speed: 0, active: false }, state().balls[1]],
    });
    const sampled = sampleGuestState(buffer, latest, null, null, 1148);

    expect(sampled.balls[0]).toEqual(latest.balls[0]);
  });

  it("prefers the freshest full board when the latest state has no board", () => {
    const buffer: { state: StateMessage; receivedAt: number }[] = [];
    const full = state({ rev: 1, boardRev: 1, board: bricks() });
    pushGuestSnapshot(buffer, full, 1000);
    const latest = state({ rev: 2, boardRev: 2, board: undefined });
    const sampled = sampleGuestState(buffer, latest, full, null, 1148);

    expect(sampled.board).toBe(full.board);
  });
});