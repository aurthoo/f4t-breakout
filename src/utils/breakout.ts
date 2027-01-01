export const W = 480;
export const H = 640;
export const WALL = 10;
export const TOP_H = 54;
export const PLAY_L = WALL;
export const PLAY_R = W - WALL;
export const PLAY_T = TOP_H;
export const PLAY_B = H - 14;

export const PADDLE_W = 84;
export const PADDLE_H = 14;
export const PADDLE_Y = PLAY_B - 26;
export const BALL_R = 7;

export const BRICK_COLS = 8;
export const BRICK_H = 22;
export const BRICK_GAP = 5;
export const BRICK_TOP = PLAY_T + 36;

export const ROW_COLORS = [
  "#e5484d",
  "#ff9f1c",
  "#ffd76e",
  "#7cb342",
  "#4db6ac",
] as const;

export type Seat = 1 | 2;

export type GamePhase = "ready" | "serve" | "playing" | "levelup" | "over";

export interface Brick {
  x: number;
  y: number;
  w: number;
  h: number;
  row: number;
  alive: boolean;
}

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  color: string;
  size: number;
}

export interface TrailPoint {
  x: number;
  y: number;
  life: number;
}

export interface Paddle {
  seat: Seat;
  x: number;
  vx: number;
}

export interface Ball {
  seat: Seat;
  x: number;
  y: number;
  vx: number;
  vy: number;
  speed: number;
  active: boolean;
}

export interface BreakoutWorld {
  phase: GamePhase;
  paddles: [Paddle, Paddle];
  balls: [Ball, Ball];
  bricks: Brick[];
  particles: Particle[];
  trails: [TrailPoint[], TrailPoint[]];
  scores: [number, number];
  lives: [number, number];
  level: number;
  best: number;
  winner: Seat | "draw" | null;
}

export interface BreakoutEvent {
  type: "paddle" | "wall" | "brick" | "lose" | "level" | "over";
  row?: number;
  seat?: Seat;
}

export interface GameResult {
  scores: [number, number];
  lives: [number, number];
  winner: Seat | "draw";
  level: number;
  best: number;
  isRecord: boolean;
  medals: [string, string];
}

export interface InputState {
  left: boolean;
  right: boolean;
}

export function baseSpeed(level: number): number {
  return 4.6 + (level - 1) * 0.55;
}

export function rowCount(level: number): number {
  return Math.min(3 + level, 5);
}

export function medalFor(score: number): string {
  if (score >= 1500) return "👑";
  if (score >= 800) return "🥇";
  if (score >= 400) return "🥈";
  if (score >= 150) return "🥉";
  return "🐣";
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export function laneWidth(): number {
  return (PLAY_R - PLAY_L) / 2;
}

export function paddleBounds(seat: Seat): { min: number; max: number } {
  const lane = laneWidth();
  return seat === 1
    ? { min: PLAY_L, max: PLAY_L + lane - PADDLE_W }
    : { min: PLAY_L + lane, max: PLAY_R - PADDLE_W };
}

export function clampSeatPaddle(seat: Seat, x: number): number {
  const { min, max } = paddleBounds(seat);
  return clamp(x, min, max);
}

function paddleIndex(seat: Seat): 0 | 1 {
  return seat === 1 ? 0 : 1;
}

function paddleFor(world: BreakoutWorld, seat: Seat): Paddle {
  return world.paddles[paddleIndex(seat)];
}

function ballFor(world: BreakoutWorld, seat: Seat): Ball {
  return world.balls[paddleIndex(seat)];
}

function resetBall(world: BreakoutWorld, seat: Seat): void {
  const ball = ballFor(world, seat);
  const paddle = paddleFor(world, seat);
  ball.x = paddle.x + PADDLE_W / 2;
  ball.y = PADDLE_Y - BALL_R - 1;
  ball.vx = 0;
  ball.vy = 0;
  ball.speed = baseSpeed(world.level);
  ball.active = false;
  world.trails[paddleIndex(seat)] = [];
}

export function buildBricks(world: BreakoutWorld): void {
  const rows = rowCount(world.level);
  const bw =
    (PLAY_R - PLAY_L - BRICK_GAP * (BRICK_COLS - 1)) / BRICK_COLS;
  const bricks: Brick[] = [];

  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < BRICK_COLS; col++) {
      bricks.push({
        x: PLAY_L + col * (bw + BRICK_GAP),
        y: BRICK_TOP + row * (BRICK_H + BRICK_GAP),
        w: bw,
        h: BRICK_H,
        row,
        alive: true,
      });
    }
  }

  world.bricks = bricks;
}

export function createWorld(best = 0): BreakoutWorld {
  const world: BreakoutWorld = {
    phase: "ready",
    paddles: [
      {
        seat: 1,
        x: paddleBounds(1).min + (laneWidth() - PADDLE_W) / 2,
        vx: 0,
      },
      {
        seat: 2,
        x: paddleBounds(2).min + (laneWidth() - PADDLE_W) / 2,
        vx: 0,
      },
    ],
    balls: [
      {
        seat: 1,
        x: paddleBounds(1).min + (laneWidth() - PADDLE_W) / 2 + PADDLE_W / 2,
        y: PADDLE_Y - BALL_R - 1,
        vx: 0,
        vy: 0,
        speed: baseSpeed(1),
        active: false,
      },
      {
        seat: 2,
        x: paddleBounds(2).min + (laneWidth() - PADDLE_W) / 2 + PADDLE_W / 2,
        y: PADDLE_Y - BALL_R - 1,
        vx: 0,
        vy: 0,
        speed: baseSpeed(1),
        active: false,
      },
    ],
    bricks: [],
    particles: [],
    trails: [[], []],
    scores: [0, 0],
    lives: [3, 3],
    level: 1,
    best,
    winner: null,
  };

  buildBricks(world);
  return world;
}

export function startWorld(best: number): BreakoutWorld {
  const world = createWorld(best);
  world.phase = "serve";
  return world;
}

export function prepareServe(
  world: BreakoutWorld,
  seats: Seat[] = [1, 2],
): void {
  for (const seat of seats) resetBall(world, seat);

  const anyActive = world.balls.some((ball) => ball.active);
  if (seats.length === 2 || !anyActive) world.phase = "serve";
  else if (world.phase !== "levelup") world.phase = "playing";
}

export function launch(world: BreakoutWorld, seat: Seat): void {
  const ball = ballFor(world, seat);
  if (ball.active) return;
  if (world.phase !== "serve" && world.phase !== "playing") return;

  const angle = Math.random() * 0.6 - 0.3 - Math.PI / 2;
  ball.vx = Math.cos(angle) * ball.speed;
  ball.vy = Math.sin(angle) * ball.speed;
  ball.active = true;

  if (world.balls.some((entry) => entry.active)) world.phase = "playing";
}

export function nextLevel(world: BreakoutWorld): void {
  world.level += 1;
  buildBricks(world);
  world.trails = [[], []];
  for (const seat of [1, 2] as const) resetBall(world, seat);
  world.phase = "levelup";
  world.winner = null;
}

export function finishGame(world: BreakoutWorld): GameResult {
  world.phase = "over";

  let winner: Seat | "draw";
  if (world.lives[0] <= 0 && world.lives[1] <= 0) {
    winner =
      world.scores[0] === world.scores[1]
        ? "draw"
        : world.scores[0] > world.scores[1]
          ? 1
          : 2;
  } else if (world.lives[0] <= 0) {
    winner = 2;
  } else if (world.lives[1] <= 0) {
    winner = 1;
  } else {
    winner =
      world.scores[0] === world.scores[1]
        ? "draw"
        : world.scores[0] > world.scores[1]
          ? 1
          : 2;
  }
  world.winner = winner;

  const isRecord = world.scores[0] > world.best;
  if (isRecord) world.best = world.scores[0];

  const scores: [number, number] = [world.scores[0], world.scores[1]];
  const lives: [number, number] = [world.lives[0], world.lives[1]];
  const medals: [string, string] = [
    medalFor(world.scores[0]),
    medalFor(world.scores[1]),
  ];

  return {
    scores,
    lives,
    winner,
    level: world.level,
    best: world.best,
    isRecord,
    medals,
  };
}

function spawnParticles(world: BreakoutWorld, brick: Brick): void {
  for (let i = 0; i < 10; i++) {
    world.particles.push({
      x: brick.x + brick.w / 2,
      y: brick.y + brick.h / 2,
      vx: (Math.random() - 0.5) * 5,
      vy: (Math.random() - 0.5) * 5 - 1,
      life: 1,
      color: ROW_COLORS[brick.row % ROW_COLORS.length],
      size: 2 + Math.random() * 3,
    });
  }
}

function updateEffects(world: BreakoutWorld, dt: number): void {
  for (let i = world.particles.length - 1; i >= 0; i--) {
    const particle = world.particles[i];
    particle.x += particle.vx * dt;
    particle.y += particle.vy * dt;
    particle.vy += 0.15 * dt;
    particle.life -= 0.045 * dt;
    if (particle.life <= 0) world.particles.splice(i, 1);
  }

  for (const trail of world.trails) {
    for (let i = trail.length - 1; i >= 0; i--) {
      const point = trail[i];
      point.life -= 0.08 * dt;
      if (point.life <= 0) trail.splice(i, 1);
    }
  }
}

function collideWithPaddle(
  world: BreakoutWorld,
  ball: Ball,
  seat: Seat,
  events: BreakoutEvent[],
): void {
  const paddle = paddleFor(world, seat);

  if (
    ball.vy > 0 &&
    ball.y + BALL_R >= PADDLE_Y &&
    ball.y + BALL_R <= PADDLE_Y + PADDLE_H + 10 &&
    ball.x >= paddle.x - BALL_R &&
    ball.x <= paddle.x + PADDLE_W + BALL_R
  ) {
    const off = clamp(
      (ball.x - (paddle.x + PADDLE_W / 2)) / (PADDLE_W / 2),
      -1,
      1,
    );
    const angle = off * 1.05;
    const speed = Math.min(
      ball.speed + Math.abs(paddle.vx) * 0.12,
      12,
    );
    ball.vx = Math.sin(angle) * speed;
    ball.vy = -Math.cos(angle) * speed;
    ball.y = PADDLE_Y - BALL_R;
    events.push({ type: "paddle", seat });
  }
}

function collideWithBricks(
  world: BreakoutWorld,
  ball: Ball,
  seat: Seat,
  events: BreakoutEvent[],
): void {
  for (const brick of world.bricks) {
    if (!brick.alive) continue;

    const hit =
      ball.x + BALL_R > brick.x &&
      ball.x - BALL_R < brick.x + brick.w &&
      ball.y + BALL_R > brick.y &&
      ball.y - BALL_R < brick.y + brick.h;

    if (!hit) continue;

    brick.alive = false;

    const px = Math.min(
      ball.x + BALL_R - brick.x,
      brick.x + brick.w - (ball.x - BALL_R),
    );
    const py = Math.min(
      ball.y + BALL_R - brick.y,
      brick.y + brick.h - (ball.y - BALL_R),
    );

    if (px < py) ball.vx = -ball.vx;
    else ball.vy = -ball.vy;

    world.scores[paddleIndex(seat)] += (5 - brick.row) * 10 + 10;
    events.push({ type: "brick", row: brick.row, seat });
    spawnParticles(world, brick);
    break;
  }
}

export function step(
  world: BreakoutWorld,
  dt: number,
  inputs: [InputState, InputState],
): { events: BreakoutEvent[]; result: GameResult | null } {
  const events: BreakoutEvent[] = [];

  if (
    world.phase === "ready" ||
    world.phase === "over" ||
    world.phase === "levelup"
  ) {
    updateEffects(world, dt);
    return { events, result: null };
  }

  for (const seat of [1, 2] as const) {
    const input = inputs[paddleIndex(seat)];
    let kx = 0;
    if (input.left) kx -= 9 * dt;
    if (input.right) kx += 9 * dt;

    const paddle = paddleFor(world, seat);
    if (kx !== 0) {
      paddle.vx = kx;
      paddle.x = clampSeatPaddle(seat, paddle.x + kx);
    } else {
      paddle.vx = 0;
    }
  }

  if (world.phase === "serve") {
    for (const seat of [1, 2] as const) {
      if (!ballFor(world, seat).active) resetBall(world, seat);
    }
    updateEffects(world, dt);
    return { events, result: null };
  }

  for (const seat of [1, 2] as const) {
    const ball = ballFor(world, seat);
    if (!ball.active) {
      resetBall(world, seat);
      continue;
    }

    ball.x += ball.vx * dt;
    ball.y += ball.vy * dt;
    world.trails[paddleIndex(seat)].push({
      x: ball.x,
      y: ball.y,
      life: 1,
    });
    if (world.trails[paddleIndex(seat)].length > 14) {
      world.trails[paddleIndex(seat)].shift();
    }

    if (ball.x - BALL_R < PLAY_L) {
      ball.x = PLAY_L + BALL_R;
      ball.vx = Math.abs(ball.vx);
      events.push({ type: "wall" });
    }
    if (ball.x + BALL_R > PLAY_R) {
      ball.x = PLAY_R - BALL_R;
      ball.vx = -Math.abs(ball.vx);
      events.push({ type: "wall" });
    }
    if (ball.y - BALL_R < PLAY_T) {
      ball.y = PLAY_T + BALL_R;
      ball.vy = Math.abs(ball.vy);
      events.push({ type: "wall" });
    }

    collideWithPaddle(world, ball, seat, events);
    collideWithBricks(world, ball, seat, events);
  }

  updateEffects(world, dt);

  const remaining = world.bricks.reduce(
    (count, brick) => (brick.alive ? count + 1 : count),
    0,
  );

  if (remaining === 0) {
    nextLevel(world);
    events.push({ type: "level" });
    return { events, result: null };
  }

  let ended = false;
  for (const seat of [1, 2] as const) {
    const ball = ballFor(world, seat);
    if (!ball.active) continue;
    if (ball.y - BALL_R <= H + 20) continue;

    world.lives[paddleIndex(seat)] -= 1;
    events.push({ type: "lose", seat });

    if (world.lives[paddleIndex(seat)] <= 0) {
      ball.active = false;
      ended = true;
    } else {
      resetBall(world, seat);
    }
  }

  if (ended) {
    return { events, result: finishGame(world) };
  }

  world.phase = world.balls.some((ball) => ball.active)
    ? "playing"
    : "serve";
  return { events, result: null };
}