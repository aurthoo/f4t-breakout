# Breakout - Agents Documentation

This document provides guidelines and instructions for agents working on the Breakout Free4Talk External App project.

## Project Overview

Breakout is a React + TypeScript + Vite-based brick breaker arcade game that runs as an External App within Free4Talk rooms. A paddle deflects a ball to destroy brick walls; the game has three lives and endless levels.

## Development Commands

| Command        | Description                                       |
| -------------- | ------------------------------------------------- |
| `pnpm dev`     | Start development server at http://localhost:5173 |
| `pnpm build`   | Build production bundle (`tsc -b && vite build`)  |
| `pnpm preview` | Preview production build                          |
| `pnpm lint`    | Run ESLint                                        |
| `pnpm test`    | Unit tests (Node test runner + Vitest)            |

## Code Style Guidelines

### TypeScript

- Use TypeScript with strict mode enabled
- `tsconfig.json` includes `noUnusedLocals`, `noUnusedParameters`, `erasableSyntaxOnly`
- Import extensions are allowed (`allowImportingTsExtensions: true`)
- Use `global.d.ts` for global type declarations

### React Components

- Functional components with hooks
- Use `useEffect` for side effects
- Use `useRef` for DOM references and mutable values
- Components should be pure where possible
- Export default for component usage

### Game Store (Zustand)

- Store located at `src/store/gameStore.ts`
- Uses `persist` middleware with name `breakout-store`
- State: `best` (number, all-time high score in points), `muted` (boolean)
- Actions: `setBest`, `setMuted`, `toggleMuted`
- The persisted `best` is a score in points. The old Ant Jump store (`antjump-store`, heights in pixels) is not read; its saved value is orphaned.

### Free4Talk Store (Zustand)

- Store located at `src/store/free4talkStore.ts`
- In-memory shared state: `me`, `participantList`, `participantScores`, `displayMode`, `isReady`, and `myBestScore` (local player's best score in points)
- Actions: `setMe`, `setParticipantList`, `setParticipantScore`, `setMyBestScore`, `setDisplayMode`, `setReady`
- The Free4Talk client stays outside the store and is cached in `App.tsx` with a ref

### Game Logic

- Pure module: `src/utils/breakout.ts` (no DOM, no audio, no React)
- Dual world: two paddles (seats 1/2), two balls, shared bricks, per-seat scores/lives. Each ball is deflected only by its owner's paddle; the first player to 0 lives loses; a level-up resets both balls to serve.
- Constants: canvas 480×640, play area, paddle/ball sizes, brick grid, row colors
- Types: `GamePhase`, `Brick`, `Particle`, `TrailPoint`, `Paddle`, `Ball`, `BreakoutWorld`, `BreakoutEvent`, `GameResult`, `InputState`; `GameResult` carries per-seat `scores`/`lives`, `winner` (1 | 2 | "draw"), `medals`, `isRecord`, and `best`
- Functions: `baseSpeed`, `rowCount`, `medalFor`, `buildBricks`, `createWorld`, `startWorld`, `prepareServe(world, seats?)`, `launch(world, seat)`, `nextLevel`, `finishGame`, `step(world, dt, [InputState, InputState])`
- `step(world, dt, inputs)` mutates the world and returns `{ events, result }`. `dt` is in 60fps frames (capped at 2.5); events carry the seat/row and drive sound effects, and `result` carries the game-over payload (per-seat scores/lives, winner/draw, medals, record/best)
- `Game.tsx` owns the canvas, DPR scaling, rAF loop, per-seat prediction/actions (the owner publishes authoritative state; the guest reconciles/predicts), HUD/overlays, and Web Audio

## Project Structure

```
f4t-breakout/
├── src/
│   ├── App.tsx               # Root with Free4Talk integration and mute-on-minimize
│   ├── App.css               # Layout, canvas, HUD, overlays
│   ├── main.tsx              # React root
│   ├── components/
│   │   ├── Game.tsx          # Breakout canvas component (input, loop, HUD, audio)
│   │   └── Lobby.tsx         # Lobby/roster/ready/start UI
│   ├── store/
│   │   ├── free4talkStore.ts # Free4Talk participant and room state
│   │   └── gameStore.ts      # Best score and mute state (persisted)
│   └── utils/
│       ├── breakout.ts       # Pure game logic, constants, types
│       └── protocol.ts       # Room/state/action wire format + validation
├── public/
│   ├── free4talk.js          # Free4Talk API client
│   ├── icon.png              # 48×48 app icon
│   └── favicon.svg
├── tests/
│   ├── breakout.test.ts      # Pure logic tests (Vitest)
│   ├── protocol.test.ts      # Seat-aware actions/message validation (Vitest)
│   ├── free4talkStore.test.mjs
│   └── responsive-layout.test.mjs
├── e2e/
│   └── two-client-harness.html  # Mock-parent two-client harness
├── vite.config.ts
├── eslint.config.js
├── tsconfig*.json
└── package.json
```

## Free4Talk Integration Guidelines

### Initialization

```typescript
const free4Talk = window.Free4Talk();
// After setting up event listeners:
free4Talk.sendReady();
```

### Event Handling

Listen for these CustomEvents on `window`:

| Event                        | Detail                                    | Description                      |
| ---------------------------- | ----------------------------------------- | -------------------------------- |
| `free4talk:me`               | `{ from, data: { id, role } }`            | Current participant info         |
| `free4talk:participant-list` | `{ from, data: [{ id, role }] }`          | Updated participant list         |
| `free4talk:display-mode`     | `{ from, data: 'NORMAL' \| 'MINIMIZED' }` | Display mode change              |
| `free4talk:ready`            | `{ from, data }`                          | Initialization complete          |
| `free4talk:message`        | `{ from, data: string }`                  | Message from another participant |

### Display Mode Handling

When display mode is `MINIMIZED`, the app must be silent. `App.tsx` stores the mode and mutes the game audio; it does not auto-unmute on return to `NORMAL` so a user's explicit mute is respected.

### App Shell

- Free4Talk handshake, event store, best-score sync, lobby/roster/ready/start gating, responsive canvas sizing, footer, and share button stay outside the game logic
- `App.tsx` owns the Free4Talk client ref, event listeners, room/lobby state, and remote-action routing by sender seat; `Game.tsx` owns the game, rendering, and per-seat input/actions
- Multiplayer: the owner publishes authoritative state with two paddles/balls/scores/lives; the guest predicts its own paddle and reconciles from the published state. MOVE/LAUNCH carry a seat and are validated against the sender's seat before applying (see `src/utils/protocol.ts`).

## Testing

### Unit Tests

- `pnpm test` runs the Node test runner for stores/layout and Vitest for the pure Breakout logic
- Logic tests cover board setup, serve/launch, per-seat paddle and brick collisions, per-seat scoring with shared bricks, per-ball life loss, win/draw, level-up reset, and seat-aware action/message validation

### Local Testing

1. Open Free4Talk with developer mode:
   ```
   https://www.free4talk.com/room/abcde?app-store-dev=true
   ```
2. Load app at `http://localhost:5173/`
3. Verify all Free4Talk events fire correctly

### Manual Checklist

- [ ] `free4talk:ready` event received
- [ ] `free4talk:me` event received with participant ID
- [ ] `free4talk:participant-list` updated correctly
- [ ] `free4talk:display-mode` handled (audio mutes when minimized)
- [ ] Both players ready → START; each launches their own ball; mouse/touch/arrow keys move your paddle
- [ ] Both score/lives panels update as bricks break (shared board); level-up resets both balls when the board clears
- [ ] Dropping your ball costs your life; 0 lives shows the result with both scores, winner/draw, medals, new-record badge, and best
- [ ] REMATCH (owner) resets both boards; SHARE SCORE copies both scores
- [ ] Mute toggles and persists; best persists across reload
- [ ] No console errors

## Publishing

### Required Files

- `index.html` must exist at the app root
- `icon.png` (48×48px) must exist in `public/`

### Hosting

- Public GitHub repository
- GitHub Pages enabled
- App accessible via `https://username.github.io/repo/path/`

### Publish Request

Send email to `free4talk.help@gmail.com` with:

```
Subject: Request to Publish an External App on Free4Talk

App Name: Breakout
App Description: A React-based brick breaker where a paddle smashes bricks through endless levels.
GitHub Username: your-username
GitHub Repository: your-repo
App Path: /
Contact Email: developer@example.com
```

### Content Policy

- ✅ Free and non-commercial
- ✅ No advertisements or monetization
- ✅ No personal information collection
- ✅ Follow Integration Protocol
- ✅ No negative performance impact

## License

MIT License - feel free to use this code for your own Free4Talk External App.