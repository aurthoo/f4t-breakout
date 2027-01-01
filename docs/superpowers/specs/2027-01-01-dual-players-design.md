# Dual-player Breakout — shared arena, per-player paddle + ball

Date: 2027-01-01
Status: approved by owner

## Intent

Each participant gets their own paddle and ball. Both players play at the same time on one shared brick arena, so the room stays a single game with one authoritative world instead of two separate games.

## Chosen approach

Shared arena with two entities:

- Owner = seat 1, left lane. First guest = seat 2, right lane.
- One shared brick wall; either ball breaks bricks; the breaker scores.
- Two balls (owner cyan, guest coral), each launched by its owner.
- A ball is deflected only by its owner's paddle. No paddle stealing.
- Per-player score and lives (3 each). A ball that passes the bottom costs that player a life.
- First player to 0 lives loses; the other wins. Both at 0 in the same step: higher score wins, otherwise draw.
- Shared board clears → level up for both, rebuild bricks, both balls return to serve.
- Level-up/continue: either player continues; the owner applies it and resets both balls to serve.
- Result: winner, both scores/lives, both medals, level, owner best/isRecord. Owner-only rematch; the guest waits/shares.

Rejected alternatives: two separate boards (half-width playfield, mobile-hostile, less like one game) and one ball with two paddles (does not give each player their own ball).

## Locked rules

- Paddles: 84×14 at the bottom. Seat 1 clamped to the left half, seat 2 to the right half. Closest paddles leave an 84px gap.
- Balls: radius 7, one per player. Serve ball sits above its own paddle; inactive ball stays in serve while the other plays.
- Bricks: 8 columns, up to 5 rows by level. Brick score `(5-row)*10 + 10` to the ball's owner. Shared destruction.
- Paddle collision: ball's own seat paddle only; angle from hit offset; paddle velocity adds a small speed boost; max speed 12.
- Loss: ball passes the bottom → that player's life −1; if still >0, that ball returns to serve; if 0, the round ends immediately after the step finishes processing both balls (so simultaneous zero lives resolves by score, else draw).
- Serve: both balls start in serve; either can launch independently; phase is `playing` when any ball is active.
- Level-up: board empty → level +1, rebuild bricks, both balls reset to serve, phase `levelup`; continue → both serve, players launch again.
- Best: the authoritative world's best is the owner's. The local best updates from the local player's result score; the result also carries the owner's best/isRecord.

## Data model

- `BreakoutWorld`: `paddles: [Paddle, Paddle]`, `balls: [Ball, Ball]`, `scores: [number, number]`, `lives: [number, number]`, `trails: [TrailPoint[], TrailPoint[]]`, plus shared `bricks`, `particles`, `level`, `best`, `winner`, `phase`.
- `Paddle { seat, x, vx }`, `Ball { seat, x, y, vx, vy, speed, active }`.
- `GameResult { scores, lives, winner, level, best, isRecord, medals }`.
- `step(world, dt, inputs: [InputState, InputState])`.
- `launch(world, seat)`, `prepareServe(world, seats = [1, 2])`, `nextLevel(world)`, `finishGame(world)`.
- Protocol state: `paddles`, `balls`, `scores`, `lives`, `result` (replacing `paddleX`/`ball`/`score`/`lives`). Actions carry `seat: 1 | 2` for `MOVE`/`LAUNCH`; `CONTINUE` is room-level.

## Authority and network

Owner remains authoritative. The owner steps with local keys for seat 1 and guest `MOVE`/`LAUNCH` applied to seat 2. The guest renders the state, predicts only its own paddle, and sends `MOVE`/`LAUNCH` for seat 2 at the existing 30 Hz cap. The owner validates that a remote `MOVE`/`LAUNCH` seat matches the sender's roster seat.

Performance budget is unchanged: state 60 Hz while playing / 20 Hz idle, board only on change, moves ≤30 Hz. Two entities add collision work, not extra publishing.

## Testing

- Pure world: two paddles/balls, per-seat movement/scores/lives, shared brick destruction, own-paddle-only deflection, per-ball loss, win/draw, level-up resets both balls, serve/launch.
- Protocol: new state/result shapes, action seat requirements, event seats.
- Build/lint/full suite, then the two-client harness: owner moves seat 1, guest moves seat 2, distinct paddle/ball positions, two HUD panels, board sync, no console errors.

## Non-goals

Separate boards, spectators becoming players, platform protocol changes, changes to ball speed/physics feel.