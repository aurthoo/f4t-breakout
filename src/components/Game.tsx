import {
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type MutableRefObject,
  type PointerEvent as ReactPointerEvent,
  type Ref,
} from "react";
import {
  BALL_R,
  H,
  PADDLE_W,
  PLAY_L,
  PLAY_R,
  PADDLE_Y,
  TOP_H,
  W,
  clampSeatPaddle,
  createWorld,
  launch,
  prepareServe,
  startWorld,
  step,
  type BreakoutEvent,
  type BreakoutWorld,
  type Brick,
  type GamePhase,
  type GameResult,
  type InputState,
  type Seat,
} from "../utils/breakout";
import { useGameStore } from "../store/gameStore";
import {
  type ActionType,
  type BoardMessage,
  type Participant,
  type Roster,
  type StateMessage,
} from "../utils/protocol";

export interface GameAction {
  type: ActionType;
  x?: number;
  seat?: 1 | 2;
}

export interface GameHandle {
  applyAction: (action: GameAction) => void;
  resync: () => void;
}

interface GameProps {
  ref?: Ref<GameHandle>;
  me: Participant;
  roster: Roster;
  roomPhase: "playing" | "paused";
  isOwner: boolean;
  epoch: number;
  stateRef: MutableRefObject<StateMessage | null>;
  boardRef: MutableRefObject<Brick[] | null>;
  sendAction: (action: GameAction) => void;
  onPublish: (
    message: Omit<StateMessage, "epoch" | "rev"> | Omit<BoardMessage, "epoch" | "rev">,
  ) => void;
  onLeave: () => void;
  onRestart: () => void;
}

function roundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function createBackground(dpr: number): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(W * dpr);
  canvas.height = Math.round(H * dpr);
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;

  ctx.scale(dpr, dpr);
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, "#1d2a44");
  bg.addColorStop(1, "#283a52");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  ctx.fillStyle = "rgba(255,255,255,.06)";
  for (let i = 0; i < 30; i++) {
    ctx.fillRect((i * 137) % W, (i * 89 + 30) % H, 2, 2);
  }

  ctx.strokeStyle = "rgba(255,255,255,.25)";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(PLAY_L, H);
  ctx.lineTo(PLAY_L, TOP_H);
  ctx.lineTo(PLAY_R, TOP_H);
  ctx.lineTo(PLAY_R, H);
  ctx.stroke();

  return canvas;
}

const OWNER_COLOR = "#4db6ac";
const GUEST_COLOR = "#ff8a65";
const OWNER_RGB = "77, 182, 172";
const GUEST_RGB = "255, 138, 101";

function createBallSprite(color: string): HTMLCanvasElement {
  const size = (BALL_R + 12) * 2;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;

  const cx = size / 2;
  const cy = size / 2;
  ctx.fillStyle = `${color}38`;
  ctx.beginPath();
  ctx.arc(cx, cy, BALL_R + 10, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(cx, cy, BALL_R, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "rgba(255,255,255,.85)";
  ctx.beginPath();
  ctx.arc(cx - 2, cy - 2, BALL_R * 0.45, 0, Math.PI * 2);
  ctx.fill();
  return canvas;
}

function createPaddleSprite(color: string): HTMLCanvasElement {
  const width = PADDLE_W + 24;
  const height = 14 + 24;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;

  ctx.fillStyle = `${color}33`;
  roundedRect(ctx, 10, 10, PADDLE_W + 4, 18, 9);
  ctx.fill();

  ctx.fillStyle = color;
  roundedRect(ctx, 12, 12, PADDLE_W, 14, 7);
  ctx.fill();

  ctx.fillStyle = "rgba(255,255,255,.75)";
  roundedRect(ctx, 14, 14, PADDLE_W - 8, 3, 2);
  ctx.fill();
  return canvas;
}

function drawBreakout(
  ctx: CanvasRenderingContext2D,
  world: BreakoutWorld,
  background: HTMLCanvasElement,
  ballSprites: [HTMLCanvasElement, HTMLCanvasElement],
  paddleSprites: [HTMLCanvasElement, HTMLCanvasElement],
): void {
  ctx.drawImage(background, 0, 0, W, H);

  for (const brick of world.bricks) {
    if (!brick.alive) continue;
    ctx.fillStyle = `hsl(${(brick.row * 71) % 360} 65% 58%)`;
    roundedRect(ctx, brick.x, brick.y, brick.w, brick.h, 4);
    ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,.25)";
    roundedRect(ctx, brick.x + 2, brick.y + 2, brick.w - 4, 4, 2);
    ctx.fill();
  }

  const ballSize = (BALL_R + 12) * 2;
  for (let seat = 0; seat < 2; seat += 1) {
    const paddle = world.paddles[seat];
    ctx.drawImage(
      paddleSprites[seat],
      paddle.x - 12,
      PADDLE_Y - 12,
      PADDLE_W + 24,
      38,
    );

    const trail = world.trails[seat];
    const rgb = seat === 0 ? OWNER_RGB : GUEST_RGB;
    for (const point of trail) {
      ctx.fillStyle = `rgba(${rgb},${point.life * 0.35})`;
      ctx.beginPath();
      ctx.arc(point.x, point.y, BALL_R * point.life * 0.8, 0, Math.PI * 2);
      ctx.fill();
    }

    const ball = world.balls[seat];
    ctx.drawImage(
      ballSprites[seat],
      ball.x - BALL_R - 12,
      ball.y - BALL_R - 12,
      ballSize,
      ballSize,
    );
  }

  for (const particle of world.particles) {
    ctx.globalAlpha = Math.max(0, particle.life);
    ctx.fillStyle = particle.color;
    ctx.fillRect(particle.x, particle.y, particle.size, particle.size);
    ctx.globalAlpha = 1;
  }

  if (world.phase === "serve") {
    ctx.fillStyle = "rgba(255,255,255,.72)";
    ctx.font = "600 13px -apple-system, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("CLICK OR PRESS SPACE TO LAUNCH YOUR BALL", W / 2, PADDLE_Y - 52);
    ctx.fillStyle = "rgba(255,255,255,.85)";
    ctx.font = "700 12px -apple-system, sans-serif";
    ctx.fillText("1", world.paddles[0].x + PADDLE_W / 2, PADDLE_Y - 22);
    ctx.fillText("2", world.paddles[1].x + PADDLE_W / 2, PADDLE_Y - 22);
  }
}

export default function Game({
  ref,
  me,
  roster,
  roomPhase,
  isOwner,
  epoch,
  stateRef,
  boardRef,
  sendAction,
  onPublish,
  onLeave,
  onRestart,
}: GameProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const worldRef = useRef<BreakoutWorld | null>(null);
  const displayRef = useRef<BreakoutWorld | null>(null);
  const keysRef = useRef<InputState>({ left: false, right: false });
  const predictedPaddleXRef = useRef(0);
  const lastInputRef = useRef(0);
  const lastMoveSentRef = useRef(0);
  const lastEpochRef = useRef<number | null>(null);
  const lastPlayedRevRef = useRef(-1);
  const resultRef = useRef<GameResult | null>(null);
  const pendingEventsRef = useRef<BreakoutEvent[]>([]);
  const boardVersionRef = useRef(1);
  const lastSentBoardRef = useRef(0);
  const lastLevelRef = useRef(1);
  const lastPublishRef = useRef(0);
  const copyTimeoutRef = useRef<number | null>(null);

  const best = useGameStore((state) => state.best);
  const setBest = useGameStore((state) => state.setBest);
  const muted = useGameStore((state) => state.muted);
  const toggleMuted = useGameStore((state) => state.toggleMuted);

  const localSeat: 0 | 1 | -1 = isOwner
    ? 0
    : roster.seat2 === me.id
      ? 1
      : -1;

  const bestRef = useRef(best);
  const mutedRef = useRef(muted);
  useEffect(() => {
    bestRef.current = best;
  }, [best]);
  useEffect(() => {
    mutedRef.current = muted;
  }, [muted]);

  const [view, setView] = useState<{
    phase: GamePhase;
    result: GameResult | null;
    level: number;
    waiting: boolean;
  }>({ phase: "ready", result: null, level: 1, waiting: true });
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!view.result || localSeat < 0) return;
    const index = localSeat === 1 ? 1 : 0;
    if (view.result.scores[index] > best) {
      setBest(view.result.scores[index]);
    }
  }, [view.result, localSeat, best, setBest]);

  const score0Ref = useRef<HTMLSpanElement>(null);
  const lives0Ref = useRef<HTMLSpanElement>(null);
  const score1Ref = useRef<HTMLSpanElement>(null);
  const lives1Ref = useRef<HTMLSpanElement>(null);
  const levelRef = useRef<HTMLSpanElement>(null);

  const propsRef = useRef(
    {
      me,
      roster,
      roomPhase,
      isOwner,
      epoch,
      stateRef,
      boardRef,
      sendAction,
      onPublish,
      onLeave,
      onRestart,
    },
  );
  useEffect(() => {
    propsRef.current = {
      me,
      roster,
      roomPhase,
      isOwner,
      epoch,
      stateRef,
      boardRef,
      sendAction,
      onPublish,
      onLeave,
      onRestart,
    };
  });

  const commitView = useCallback(
    (
      phase: GamePhase,
      result: GameResult | null,
      level: number,
      waiting: boolean,
    ) => {
      setView((previous) =>
        previous.phase === phase &&
        previous.result === result &&
        previous.level === level &&
        previous.waiting === waiting
          ? previous
          : { phase, result, level, waiting },
      );
    },
    [],
  );

  const beep = useCallback(
    (
      freq: number,
      duration: number,
      type: OscillatorType = "sine",
      volume = 0.12,
    ) => {
      if (mutedRef.current) return;
      try {
        const AudioCtor =
          window.AudioContext ??
          (window as Window & { webkitAudioContext?: typeof AudioContext })
            .webkitAudioContext;
        if (!AudioCtor) return;
        audioRef.current ??= new AudioCtor();
        const audio = audioRef.current;
        if (audio.state === "suspended") void audio.resume();
        const oscillator = audio.createOscillator();
        const gain = audio.createGain();
        oscillator.type = type;
        oscillator.frequency.value = freq;
        gain.gain.setValueAtTime(volume, audio.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + duration);
        oscillator.connect(gain).connect(audio.destination);
        oscillator.start();
        oscillator.stop(audio.currentTime + duration);
      } catch {
        // Audio is optional; game play continues without it.
      }
    },
    [],
  );

  const audioRef = useRef<AudioContext | null>(null);

  const playEvent = useCallback((event: BreakoutEvent) => {
    switch (event.type) {
      case "paddle":
        beep(440, 0.06, "square", 0.08);
        break;
      case "wall":
        beep(320, 0.04, "sine", 0.05);
        break;
      case "brick":
        beep(520 + (event.row ?? 0) * 60, 0.06, "square", 0.07);
        break;
      case "lose":
        beep(200, 0.25, "sawtooth", 0.13);
        window.setTimeout(() => beep(120, 0.35, "sawtooth", 0.12), 140);
        break;
      case "level":
        [523, 659, 784].forEach((freq, index) => {
          window.setTimeout(() => beep(freq, 0.14, "sine", 0.1), index * 110);
        });
        break;
    }
  }, [beep]);

  const publishNow = useCallback(() => {
    const props = propsRef.current;
    if (!props.isOwner) return;
    const world = worldRef.current;
    if (!world) return;

    const includeBoard = boardVersionRef.current !== lastSentBoardRef.current;
    lastSentBoardRef.current = boardVersionRef.current;

    props.onPublish({
      kind: "STATE",
      v: 1,
      phase: world.phase,
      paddles: [world.paddles[0], world.paddles[1]],
      balls: [world.balls[0], world.balls[1]],
      scores: [world.scores[0], world.scores[1]],
      lives: [world.lives[0], world.lives[1]],
      level: world.level,
      best: world.best,
      result: resultRef.current,
      events: pendingEventsRef.current.splice(0),
      boardRev: boardVersionRef.current,
      ...(includeBoard ? { board: world.bricks } : {}),
    });
  }, []);

  const applyAction = useCallback(
      (action: GameAction) => {
        const props = propsRef.current;
        if (!props.isOwner) return;
        const world = worldRef.current;
        if (!world || world.phase === "over") return;

        if (
          action.type === "MOVE" &&
          action.seat !== undefined &&
          typeof action.x === "number"
        ) {
          if (world.phase === "serve" || world.phase === "playing") {
            const paddle =
              action.seat === 1 ? world.paddles[0] : world.paddles[1];
            paddle.x = clampSeatPaddle(action.seat, action.x);
            paddle.vx = 0;
          }
          // The owner loop publishes on its normal cadence; no need to flood.
          return;
        }

        if (action.type === "LAUNCH" && action.seat) {
          if (world.phase === "serve" || world.phase === "playing") {
            launch(world, action.seat);
            playEvent({ type: "paddle", seat: action.seat });
            publishNow();
          }
          return;
        }

        if (action.type === "CONTINUE") {
          if (world.phase === "levelup") {
            prepareServe(world);
            publishNow();
          }
        }
      },
      [playEvent, publishNow],
    );

const resync = useCallback(() => {
  if (!propsRef.current.isOwner) return;
  lastSentBoardRef.current = -1;
  publishNow();
}, [publishNow]);

useImperativeHandle(ref, () => ({ applyAction, resync }), [applyAction, resync]);

const startedEpochRef = useRef<number | null>(null);

const startOwnerWorld = useCallback(() => {
  const world = startWorld(bestRef.current);
  worldRef.current = world;
  displayRef.current = createWorld(bestRef.current);
  resultRef.current = null;
  pendingEventsRef.current.length = 0;
  boardVersionRef.current = 1;
  lastSentBoardRef.current = 0;
  lastLevelRef.current = 1;
  lastPublishRef.current = 0;
  commitView("serve", null, 1, false);
  publishNow();
}, [commitView, publishNow]);

useEffect(() => {
  if (!isOwner || roomPhase !== "playing") return;
  if (startedEpochRef.current === epoch) return;
  startedEpochRef.current = epoch;
  startOwnerWorld();
}, [isOwner, roomPhase, epoch, startOwnerWorld]);

  useEffect(() => {
    if (isOwner) return;
    displayRef.current = createWorld(bestRef.current);
    lastEpochRef.current = null;
    lastPlayedRevRef.current = -1;
  }, [isOwner, epoch, best]);

  const syncDisplay = useCallback((state: StateMessage): void => {
    const world = displayRef.current;
    if (!world) return;
    world.phase = state.phase;
    world.paddles[0] = { ...state.paddles[0], vx: 0 };
    world.paddles[1] = { ...state.paddles[1], vx: 0 };
    world.balls[0] = { ...state.balls[0] };
    world.balls[1] = { ...state.balls[1] };
    world.scores = [state.scores[0], state.scores[1]];
    world.lives = [state.lives[0], state.lives[1]];
    world.level = state.level;
    world.best = state.best;
    world.winner = state.result?.winner ?? null;
    if (state.board) world.bricks = state.board;
    else if (boardRef.current) world.bricks = boardRef.current;
    world.trails[0] = [{ x: world.balls[0].x, y: world.balls[0].y, life: 1 }];
    world.trails[1] = [{ x: world.balls[1].x, y: world.balls[1].y, life: 1 }];
  }, [boardRef]);

  const shareScore = useCallback(async () => {
    const props = propsRef.current;
    const result = props.isOwner
      ? resultRef.current
      : props.stateRef.current?.result;
    const world = worldRef.current;
    const state = props.stateRef.current;
    const scores =
      result?.scores ??
      [
        world?.scores[0] ?? state?.scores[0] ?? 0,
        world?.scores[1] ?? state?.scores[1] ?? 0,
      ];
    const level = result?.level ?? world?.level ?? state?.level ?? 1;
    const winner =
      result?.winner === 1
        ? "Player 1 wins"
        : result?.winner === 2
          ? "Player 2 wins"
          : result?.winner === "draw"
            ? "Draw"
            : "";
    const text = `Breakout — ${scores[0]} – ${scores[1]} (Level ${level}${
      winner ? `, ${winner}` : ""
    })\n${window.location.href}`;

    const done = () => {
      setCopied(true);
      if (copyTimeoutRef.current !== null) {
        window.clearTimeout(copyTimeoutRef.current);
      }
      copyTimeoutRef.current = window.setTimeout(() => setCopied(false), 1500);
    };

    const fallback = () => {
      const area = document.createElement("textarea");
      area.value = text;
      area.style.position = "fixed";
      area.style.opacity = "0";
      document.body.appendChild(area);
      area.select();
      try {
        document.execCommand("copy");
        done();
      } catch {
        // Clipboard unavailable; leave the score on screen.
      }
      document.body.removeChild(area);
    };

    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        done();
      } else {
        fallback();
      }
    } catch {
      fallback();
    }
  }, []);

  const pointerX = (clientX: number): number => {
    const canvas = canvasRef.current;
    if (!canvas) return 0;
    const rect = canvas.getBoundingClientRect();
    return ((clientX - rect.left) / rect.width) * W;
  };

  const sendMove = useCallback(
    (x: number, seat: Seat) => {
      const now = performance.now();
      if (now - lastMoveSentRef.current < 1000 / 30) return;
      lastMoveSentRef.current = now;
      sendAction({ type: "MOVE", x, seat });
    },
    [sendAction],
  );

  const handlePointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const props = propsRef.current;
    const world = worldRef.current;
    if (!world) return;
    if (props.roomPhase === "paused") return;

    if (props.isOwner) {
      if (world.phase !== "serve" && world.phase !== "playing") return;
      world.paddles[0].x = clampSeatPaddle(
        1,
        pointerX(event.clientX) - PADDLE_W / 2,
      );
      world.paddles[0].vx = 0;
      return;
    }

    const seat: Seat | null =
      props.roster.seat2 === props.me.id ? 2 : null;
    if (!seat) return;

    const state = props.stateRef.current;
    if (!state) return;
    if (state.phase !== "serve" && state.phase !== "playing") return;

    const x = clampSeatPaddle(seat, pointerX(event.clientX) - PADDLE_W / 2);
    predictedPaddleXRef.current = x;
    lastInputRef.current = performance.now();
    sendMove(x, seat);
  };

  const handlePointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    const props = propsRef.current;
    const world = worldRef.current;
    if (!world || props.roomPhase === "paused") return;

    if (props.isOwner) {
      if (world.phase === "serve") {
        launch(world, 1);
        playEvent({ type: "paddle", seat: 1 });
        publishNow();
      } else if (world.phase === "playing") {
        world.paddles[0].x = clampSeatPaddle(
          1,
          pointerX(event.clientX) - PADDLE_W / 2,
        );
        world.paddles[0].vx = 0;
      } else if (world.phase === "levelup") {
        prepareServe(world);
        publishNow();
      }
      return;
    }

    const state = props.stateRef.current;
    if (!state) return;
    const seat: Seat | null = props.roster.seat2 === props.me.id ? 2 : null;
    if (!seat) return;

    if (state.phase === "serve") {
      sendAction({ type: "LAUNCH", seat });
    } else if (state.phase === "playing") {
      const x = clampSeatPaddle(seat, pointerX(event.clientX) - PADDLE_W / 2);
      predictedPaddleXRef.current = x;
      lastInputRef.current = performance.now();
      sendMove(x, seat);
    } else if (state.phase === "levelup") {
      sendAction({ type: "CONTINUE" });
    }
  };

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const props = propsRef.current;
      if (event.code === "ArrowLeft" || event.code === "KeyA") {
        keysRef.current.left = true;
        event.preventDefault();
        return;
      }
      if (event.code === "ArrowRight" || event.code === "KeyD") {
        keysRef.current.right = true;
        event.preventDefault();
        return;
      }
      if (event.code !== "Space") return;
      event.preventDefault();

      const world = worldRef.current;
      if (!world) return;

      if (props.isOwner) {
        if (world.phase === "serve") {
          launch(world, 1);
          playEvent({ type: "paddle", seat: 1 });
          publishNow();
        } else if (world.phase === "levelup") {
          prepareServe(world);
          publishNow();
        } else if (world.phase === "over" && resultRef.current) {
          props.onRestart();
        }
      } else {
        const state = props.stateRef.current;
        if (!state) return;
        const seat: Seat | null = props.roster.seat2 === props.me.id ? 2 : null;
        if (!seat) return;
        if (state.phase === "serve") {
          props.sendAction({ type: "LAUNCH", seat });
        } else if (state.phase === "levelup") {
          props.sendAction({ type: "CONTINUE" });
        }
      }
    };

    const onKeyUp = (event: KeyboardEvent) => {
      if (event.code === "ArrowLeft" || event.code === "KeyA") {
        keysRef.current.left = false;
      }
      if (event.code === "ArrowRight" || event.code === "KeyD") {
        keysRef.current.right = false;
      }
    };

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
    };
  }, [playEvent, publishNow]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const background = createBackground(dpr);
    const ballSprites: [HTMLCanvasElement, HTMLCanvasElement] = [
      createBallSprite(OWNER_COLOR),
      createBallSprite(GUEST_COLOR),
    ];
    const paddleSprites: [HTMLCanvasElement, HTMLCanvasElement] = [
      createPaddleSprite(OWNER_COLOR),
      createPaddleSprite(GUEST_COLOR),
    ];

    if (!worldRef.current) worldRef.current = createWorld(bestRef.current);
    if (!displayRef.current) displayRef.current = createWorld(bestRef.current);

    let last = performance.now();
    let raf = 0;

    const loop = (time: number) => {
      raf = requestAnimationFrame(loop);
      if (document.hidden) {
        last = time;
        return;
      }

      const dt = Math.min((time - last) / 16.666, 2.5);
      last = time;
      const props = propsRef.current;
      const world = worldRef.current;
      if (!world) return;

      if (props.isOwner) {
        if (props.roomPhase !== "paused") {
          const { events, result } = step(world, dt, [
            keysRef.current,
            { left: false, right: false },
          ]);
          for (const event of events) {
            pendingEventsRef.current.push(event);
            playEvent(event);
          }
          if (result) {
            resultRef.current = result;
            world.phase = "over";
          }
          const boardChanged =
            events.some((event) => event.type === "brick") ||
            world.level !== lastLevelRef.current;
          if (world.level !== lastLevelRef.current) {
            lastLevelRef.current = world.level;
          }
          if (boardChanged) boardVersionRef.current += 1;

          const cadence = world.phase === "playing" ? 1000 / 60 : 1000 / 20;
          if (
            time - lastPublishRef.current >= cadence ||
            world.phase === "over"
          ) {
            publishNow();
            lastPublishRef.current = time;
          }
        }
        commitView(world.phase, resultRef.current, world.level, false);
      } else {
        const state = props.stateRef.current;
        if (state) {
          if (state.epoch !== lastEpochRef.current) {
            lastEpochRef.current = state.epoch;
            lastPlayedRevRef.current = -1;
            if (state.board) displayRef.current!.bricks = state.board;
          }
          syncDisplay(state);

          const now = performance.now();
          const seat: 0 | 1 | null =
            props.roster.seat2 === props.me.id ? 1 : null;
          const inputFresh = now - lastInputRef.current < 220;
          const keys = keysRef.current;
          if (
            seat !== null &&
            (state.phase === "playing" || state.phase === "serve") &&
            (keys.left || keys.right)
          ) {
            if (!inputFresh) predictedPaddleXRef.current = state.paddles[seat].x;
            if (keys.left) {
              predictedPaddleXRef.current = clampSeatPaddle(
                (seat + 1) as Seat,
                predictedPaddleXRef.current - 9 * dt,
              );
            }
            if (keys.right) {
              predictedPaddleXRef.current = clampSeatPaddle(
                (seat + 1) as Seat,
                predictedPaddleXRef.current + 9 * dt,
              );
            }
            lastInputRef.current = now;
            if (now - lastMoveSentRef.current > 1000 / 30) {
              lastMoveSentRef.current = now;
              props.sendAction({
                type: "MOVE",
                x: predictedPaddleXRef.current,
                seat: (seat + 1) as Seat,
              });
            }
            displayRef.current!.paddles[seat].x = predictedPaddleXRef.current;
          } else if (seat !== null && inputFresh) {
            displayRef.current!.paddles[seat].x = predictedPaddleXRef.current;
          } else if (seat !== null) {
            predictedPaddleXRef.current = state.paddles[seat].x;
            displayRef.current!.paddles[seat].x = predictedPaddleXRef.current;
          }

          if (state.rev !== lastPlayedRevRef.current) {
            for (const event of state.events) playEvent(event);
            lastPlayedRevRef.current = state.rev;
          }

          commitView(state.phase, state.result, state.level, false);
        } else {
          commitView("ready", null, 1, true);
        }
      }

      const drawWorld = props.isOwner ? world : displayRef.current;
      if (drawWorld) {
        drawBreakout(ctx, drawWorld, background, ballSprites, paddleSprites);
      }

      const score0 = score0Ref.current;
      const score1 = score1Ref.current;
      const lives0 = lives0Ref.current;
      const lives1 = lives1Ref.current;
      const level = levelRef.current;
      const setText = (node: HTMLSpanElement | null, value: string): void => {
        if (node && node.textContent !== value) node.textContent = value;
      };
      setText(score0, String(drawWorld?.scores[0] ?? 0));
      setText(score1, String(drawWorld?.scores[1] ?? 0));
      setText(lives0, "❤".repeat(Math.max(0, drawWorld?.lives[0] ?? 0)));
      setText(lives1, "❤".repeat(Math.max(0, drawWorld?.lives[1] ?? 0)));
      setText(level, String(drawWorld?.level ?? 1));
    };

    raf = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(raf);
      if (copyTimeoutRef.current !== null) {
        window.clearTimeout(copyTimeoutRef.current);
      }
    };
  }, [commitView, playEvent, publishNow, syncDisplay]);

  const isPlayer =
    roster.seat1 === me.id || roster.seat2 === me.id;
  const showPaused = roomPhase === "paused";
  const showWaiting = !isOwner && view.waiting && !showPaused;
  const showLevelup = view.phase === "levelup" && !showPaused;
  const showOver = view.phase === "over" && view.result !== null && !showPaused;

  return (
    <div
      className="wrap"
      id="wrap"
      onPointerMove={handlePointerMove}
      onPointerDown={handlePointerDown}
    >
      <canvas ref={canvasRef} width={W} height={H} />

      <div className="hud">
        <div className={`hud-player${localSeat === 0 ? " is-local" : ""}`}>
          <small>{localSeat === 0 ? "YOU" : localSeat === -1 ? "PLAYER 1" : "OPPONENT"}</small>
          <span className="hud-dot owner" aria-hidden="true" />
          <span ref={score0Ref}>0</span>
          <span ref={lives0Ref}>{"❤".repeat(3)}</span>
        </div>
        <div className="hud-level">
          <small>LEVEL</small>
          <span ref={levelRef}>1</span>
        </div>
        <div className={`hud-player${localSeat === 1 ? " is-local" : ""}`}>
          <small>{localSeat === 1 ? "YOU" : localSeat === -1 ? "PLAYER 2" : "OPPONENT"}</small>
          <span className="hud-dot guest" aria-hidden="true" />
          <span ref={score1Ref}>0</span>
          <span ref={lives1Ref}>{"❤".repeat(3)}</span>
        </div>
      </div>

      <button
        id="mute-btn"
        type="button"
        title="Toggle sound"
        onClick={(event) => {
          event.currentTarget.blur();
          toggleMuted();
        }}
      >
        {muted ? "🔇" : "🔊"}
      </button>

      {showPaused && (
        <div className="overlay">
          <div className="medal">⏸</div>
          <div className="title" style={{ fontSize: 30 }}>
            MATCH PAUSED
          </div>
          <div className="tip">
            {isOwner
              ? "Your opponent left the room."
              : "Waiting for the host to resume or restart."}
          </div>
          {isOwner && isPlayer && (
            <div className="btn-row">
              <button
                className="btn-primary"
                type="button"
                onClick={(event) => {
                  event.currentTarget.blur();
                  onRestart();
                }}
              >
                RESTART
              </button>
              <button
                className="btn-ghost"
                type="button"
                onClick={(event) => {
                  event.currentTarget.blur();
                  onLeave();
                }}
              >
                BACK TO LOBBY
              </button>
            </div>
          )}
        </div>
      )}

      {showWaiting && (
        <div className="overlay">
          <div className="tip">Waiting for the host’s first frame…</div>
        </div>
      )}

      {showLevelup && (
        <div className="overlay">
          <div className="medal">⚡</div>
          <div className="title" style={{ fontSize: 30 }}>
            LEVEL {view.level}
          </div>
          <div className="tip">
            Bricks cleared — both balls return to serve. Either player can
            continue.
          </div>
          <div className="btn-row">
            <button
              className="btn-primary"
              type="button"
              onClick={(event) => {
                event.currentTarget.blur();
                if (isOwner) {
                  const world = worldRef.current;
                  if (world) {
                    prepareServe(world);
                    publishNow();
                  }
                } else {
                  sendAction({ type: "CONTINUE" });
                }
              }}
            >
              CONTINUE
            </button>
          </div>
        </div>
      )}

      {showOver && view.result && (
        <div className="overlay">
          <div className="medal">
            {view.result.winner === "draw"
              ? "🤝"
              : view.result.medals[view.result.winner === 1 ? 0 : 1]}
          </div>
          <div className="title" style={{ fontSize: 30 }}>
            {view.result.winner === "draw"
              ? "DRAW"
              : view.result.winner === 1
                ? localSeat === 0
                  ? "YOU WIN"
                  : "PLAYER 1 WINS"
                : localSeat === 1
                  ? "YOU WIN"
                  : "PLAYER 2 WINS"}
          </div>
          <div className="result-players">
            <div
              className={`result-player${
                view.result.winner === 1 ? " is-winner" : ""
              }`}
            >
              <span className="result-tag">
                {localSeat === 0 ? "YOU" : localSeat === -1 ? "PLAYER 1" : "OPPONENT"}
              </span>
              <span className="result-medal">{view.result.medals[0]}</span>
              <strong>{view.result.scores[0]}</strong>
              <small>Lives {view.result.lives[0]}</small>
            </div>
            <div
              className={`result-player${
                view.result.winner === 2 ? " is-winner" : ""
              }`}
            >
              <span className="result-tag">
                {localSeat === 1 ? "YOU" : localSeat === -1 ? "PLAYER 2" : "OPPONENT"}
              </span>
              <span className="result-medal">{view.result.medals[1]}</span>
              <strong>{view.result.scores[1]}</strong>
              <small>Lives {view.result.lives[1]}</small>
            </div>
          </div>
          {isOwner && view.result.isRecord && (
            <div className="new-record">🏆 NEW RECORD!</div>
          )}
          <div className="best">Best: {best}</div>
          <div className="btn-row">
            {isOwner && isPlayer ? (
              <>
                <button
                  className="btn-primary"
                  type="button"
                  onClick={(event) => {
                    event.currentTarget.blur();
                    onRestart();
                  }}
                >
                  REMATCH
                </button>
                <button
                  className="btn-ghost"
                  type="button"
                  onClick={(event) => {
                    event.currentTarget.blur();
                    void shareScore();
                  }}
                >
                  {copied ? "Copied!" : "SHARE SCORE"}
                </button>
                <button
                  className="btn-ghost"
                  type="button"
                  onClick={(event) => {
                    event.currentTarget.blur();
                    onLeave();
                  }}
                >
                  BACK TO LOBBY
                </button>
              </>
            ) : (
              <>
                <span className="tip">
                  {isPlayer
                    ? "Waiting for the host to play again…"
                    : "Spectating · the host can start again"}
                </span>
                <button
                  className="btn-ghost"
                  type="button"
                  onClick={(event) => {
                    event.currentTarget.blur();
                    void shareScore();
                  }}
                >
                  {copied ? "Copied!" : "SHARE SCORE"}
                </button>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}