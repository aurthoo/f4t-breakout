import { describe, expect, test } from "vitest";
import {
  PADDLE_W,
  PADDLE_Y,
  createWorld,
  launch,
  medalFor,
  paddleBounds,
  prepareServe,
  startWorld,
  step,
  type BreakoutWorld,
  type InputState,
} from "../src/utils/breakout";

const idle: [InputState, InputState] = [
  { left: false, right: false },
  { left: false, right: false },
];

const inputs = (
  left1: boolean,
  right1: boolean,
  left2: boolean,
  right2: boolean,
): [InputState, InputState] => [
  { left: left1, right: right1 },
  { left: left2, right: right2 },
];

const ball = (world: BreakoutWorld, seat: 1 | 2) => world.balls[seat - 1];

const dropBall = (world: BreakoutWorld, seat: 1 | 2 = 1): void => {
  const target = ball(world, seat);
  target.x = 100;
  target.y = 650;
  target.vx = 0;
  target.vy = 20;
  target.active = true;
  world.phase = "playing";
};

const launchBoth = (world: BreakoutWorld): void => {
  launch(world, 1);
  launch(world, 2);
};

describe("breakout setup", () => {
  test("creates two lanes, two balls and a full first board", () => {
    const world = createWorld(0);

    expect(world.phase).toBe("ready");
    expect(world.scores).toEqual([0, 0]);
    expect(world.lives).toEqual([3, 3]);
    expect(world.level).toBe(1);
    expect(world.best).toBe(0);
    expect(world.bricks).toHaveLength(32);
    expect(world.paddles).toHaveLength(2);
    expect(world.balls).toHaveLength(2);
    expect(world.paddles[0].seat).toBe(1);
    expect(world.paddles[1].seat).toBe(2);
    expect(world.paddles[0].x + PADDLE_W).toBeLessThan(world.paddles[1].x);
    expect(world.paddles[0].x).toBeGreaterThanOrEqual(paddleBounds(1).min);
    expect(world.paddles[0].x).toBeLessThanOrEqual(paddleBounds(1).max);
    expect(world.paddles[1].x).toBeGreaterThanOrEqual(paddleBounds(2).min);
    expect(world.paddles[1].x).toBeLessThanOrEqual(paddleBounds(2).max);
    expect(world.balls.every((entry) => !entry.active)).toBe(true);
    expect(world.balls[0].x).toBe(world.paddles[0].x + PADDLE_W / 2);
    expect(world.balls[1].x).toBe(world.paddles[1].x + PADDLE_W / 2);
    expect(world.balls[0].y).toBe(PADDLE_Y - 8);
    expect(world.balls[1].y).toBe(PADDLE_Y - 8);
  });

  test("startWorld serves both balls above their own paddles", () => {
    const world = startWorld(0);

    expect(world.phase).toBe("serve");
    expect(world.balls[0].active).toBe(false);
    expect(world.balls[1].active).toBe(false);
    expect(world.balls[0].y).toBe(PADDLE_Y - 8);
    expect(world.balls[1].y).toBe(PADDLE_Y - 8);
  });
});

describe("breakout actions", () => {
  test("launching one ball starts play and leaves the other in serve", () => {
    const world = startWorld(0);

    launch(world, 1);

    expect(world.phase).toBe("playing");
    expect(world.balls[0].active).toBe(true);
    expect(world.balls[0].vy).toBeLessThan(0);
    expect(world.balls[1].active).toBe(false);
    expect(world.balls[1].y).toBe(PADDLE_Y - 8);
  });

  test("both balls can be live at once", () => {
    const world = startWorld(0);

    launchBoth(world);

    expect(world.balls[0].active).toBe(true);
    expect(world.balls[1].active).toBe(true);
    expect(world.phase).toBe("playing");
  });

  test("prepareServe resets both balls and uses the current level speed", () => {
    const world = startWorld(0);
    world.level = 3;

    prepareServe(world);

    expect(world.phase).toBe("serve");
    expect(world.balls[0].speed).toBeCloseTo(4.6 + 2 * 0.55);
    expect(world.balls[1].speed).toBeCloseTo(4.6 + 2 * 0.55);
    expect(world.balls[0].active).toBe(false);
    expect(world.balls[1].active).toBe(false);
    expect(world.balls[0].x).toBe(world.paddles[0].x + PADDLE_W / 2);
    expect(world.balls[1].x).toBe(world.paddles[1].x + PADDLE_W / 2);
    expect(world.balls[0].vx).toBe(0);
    expect(world.balls[1].vy).toBe(0);
  });

  test("keyboard input moves each paddle in its own lane", () => {
    const world = startWorld(0);
    const before1 = world.paddles[0].x;
    const before2 = world.paddles[1].x;

    step(world, 10, inputs(true, false, false, true));

    expect(world.paddles[0].x).toBeLessThan(before1);
    expect(world.paddles[1].x).toBeGreaterThan(before2);
    expect(world.paddles[0].x).toBeGreaterThanOrEqual(paddleBounds(1).min);
    expect(world.paddles[1].x).toBeLessThanOrEqual(paddleBounds(2).max);
  });

  test("paddles clamp to their lane boundaries", () => {
    const world = startWorld(0);

    for (let i = 0; i < 200; i += 1) {
      step(world, 10, inputs(true, false, false, false));
    }
    expect(world.paddles[0].x).toBe(paddleBounds(1).min);

    for (let i = 0; i < 200; i += 1) {
      step(world, 10, inputs(false, false, false, true));
    }
    expect(world.paddles[1].x).toBe(paddleBounds(2).max);
  });
});

describe("breakout collisions", () => {
  test("a seat 1 ball bounces off the seat 1 paddle", () => {
    const world = startWorld(0);
    launch(world, 1);
    const target = ball(world, 1);
    target.x = world.paddles[0].x + PADDLE_W / 2;
    target.y = PADDLE_Y - 8;
    target.vx = 0;
    target.vy = 4;

    const { events } = step(world, 1, idle);

    expect(target.vy).toBeLessThan(0);
    expect(events.some((event) => event.type === "paddle" && event.seat === 1)).toBe(
      true,
    );
    expect(world.lives[0]).toBe(3);
  });

  test("a ball does not bounce off the opponent's paddle", () => {
    const world = startWorld(0);
    launch(world, 1);
    const target = ball(world, 1);
    target.x = world.paddles[1].x + PADDLE_W / 2;
    target.y = PADDLE_Y - 8;
    target.vx = 0;
    target.vy = 100;

    const { events } = step(world, 1, idle);

    expect(events.some((event) => event.type === "paddle" && event.seat === 1)).toBe(
      false,
    );
    expect(world.lives[0]).toBe(2);
    expect(world.balls[0].active).toBe(false);
  });

  test("each ball scores its own bricks and bricks are shared", () => {
    const world = startWorld(0);
    launch(world, 1);
    const top = world.bricks[0];
    const second = world.bricks[8];
    const first = ball(world, 1);
    first.x = top.x + top.w / 2;
    first.y = top.y + top.h / 2;
    first.vx = 0;
    first.vy = 1;

    step(world, 1, idle);

    expect(top.alive).toBe(false);
    expect(world.scores[0]).toBe(60);
    expect(world.scores[1]).toBe(0);

    first.active = false;
    launch(world, 2);
    const secondBall = ball(world, 2);
    secondBall.x = second.x + second.w / 2;
    secondBall.y = second.y + second.h / 2;
    secondBall.vx = 0;
    secondBall.vy = 1;

    const secondStep = step(world, 1, idle);

    expect(second.alive).toBe(false);
    expect(world.scores[1]).toBe(50);
    expect(world.scores[0]).toBe(60);
    expect(
      secondStep.events.some(
        (event) => event.type === "brick" && event.row === 1 && event.seat === 2,
      ),
    ).toBe(true);
  });
});

describe("breakout transitions", () => {
  test("losing one ball costs that player a life and returns their ball to serve", () => {
    const world = startWorld(0);
    launch(world, 1);
    dropBall(world, 1);

    const { events, result } = step(world, 120, idle);

    expect(result).toBeNull();
    expect(world.lives[0]).toBe(2);
    expect(world.lives[1]).toBe(3);
    expect(world.balls[0].active).toBe(false);
    expect(world.balls[0].y).toBe(PADDLE_Y - 8);
    expect(world.balls[1].active).toBe(false);
    expect(world.phase).toBe("serve");
    expect(events.some((event) => event.type === "lose" && event.seat === 1)).toBe(
      true,
    );
  });

  test("one ball can be in serve while the other plays", () => {
    const world = startWorld(0);
    launchBoth(world);
    const parked = ball(world, 2);
    parked.y = 300;
    parked.vx = 0;
    parked.vy = 0;
    dropBall(world, 1);

    const { result } = step(world, 120, idle);

    expect(result).toBeNull();
    expect(world.lives[0]).toBe(2);
    expect(world.lives[1]).toBe(3);
    expect(world.balls[0].active).toBe(false);
    expect(world.balls[1].active).toBe(true);
    expect(world.phase).toBe("playing");
  });

  test("running out of lives ends the round and reports the winner", () => {
    const world = startWorld(0);
    world.lives[0] = 1;
    world.scores[0] = 250;
    world.scores[1] = 40;
    launch(world, 1);
    dropBall(world, 1);

    const { result } = step(world, 120, idle);

    expect(result).not.toBeNull();
    expect(result?.winner).toBe(2);
    expect(result?.scores).toEqual([250, 40]);
    expect(result?.lives).toEqual([0, 3]);
    expect(result?.best).toBe(250);
    expect(result?.isRecord).toBe(true);
    expect(result?.medals).toEqual([medalFor(250), medalFor(40)]);
    expect(world.phase).toBe("over");
  });

  test("simultaneous zero lives resolves by score", () => {
    const world = startWorld(0);
    world.lives = [1, 1];
    world.scores = [300, 200];
    launchBoth(world);
    dropBall(world, 1);
    dropBall(world, 2);

    const { result } = step(world, 120, idle);

    expect(result?.winner).toBe(1);
    expect(result?.lives).toEqual([0, 0]);
  });

  test("simultaneous zero lives with equal scores is a draw", () => {
    const world = startWorld(0);
    world.lives = [1, 1];
    world.scores = [300, 300];
    launchBoth(world);
    dropBall(world, 1);
    dropBall(world, 2);

    const { result } = step(world, 120, idle);

    expect(result?.winner).toBe("draw");
  });

  test("clearing the board levels up and resets both balls to serve", () => {
    const world = startWorld(0);
    for (const brick of world.bricks) brick.alive = false;
    launchBoth(world);

    const { events } = step(world, 1, idle);

    expect(world.level).toBe(2);
    expect(world.phase).toBe("levelup");
    expect(world.bricks).toHaveLength(40);
    expect(world.balls[0].active).toBe(false);
    expect(world.balls[1].active).toBe(false);
    expect(world.balls[0].y).toBe(PADDLE_Y - 8);
    expect(world.balls[1].y).toBe(PADDLE_Y - 8);
    expect(world.trails[0]).toEqual([]);
    expect(events.some((event) => event.type === "level")).toBe(true);
  });

  test("prepareServe can keep one ball in play while the other serves", () => {
    const world = startWorld(0);
    launchBoth(world);
    const parked = ball(world, 2);
    parked.y = 300;
    parked.vx = 0;
    parked.vy = 0;

    prepareServe(world, [1]);

    expect(world.phase).toBe("playing");
    expect(world.balls[0].active).toBe(false);
    expect(world.balls[1].active).toBe(true);

    prepareServe(world, [1, 2]);
    expect(world.phase).toBe("serve");
    expect(world.balls[0].active).toBe(false);
    expect(world.balls[1].active).toBe(false);
  });
});