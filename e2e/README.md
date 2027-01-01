# Two-client harness (mock Free4Talk parent)

Drives two instances of the app in iframes and relays their TCP messages, adding
the platform's `from` field on app-to-app messages. This is a **mock parent, not a
Free4Talk room** — it verifies the app's lobby/start/play/board-sync logic, not
the hosted integration.

## Run

The vendored client treats `http://localhost:3456` as dev and expects its parent
on `http://localhost:6969`, so both servers are needed.

1. App dev server:
   `pnpm dev --port 3456 --strictPort`
2. Serve this folder on the parent origin:
   `python3 -m http.server 6969` (from this `e2e/` directory)
3. Open <http://localhost:6969/two-client-harness.html>, bring the browser tab to
   the foreground, and use the in-app buttons in both frames.

The top bar also has synthetic action buttons (owner/guest ready, start,
restart, owner/guest launch, owner/guest move) for quick protocol checks; the
in-app buttons are the real UI.

## What to watch

- Lobby: both seats render, `0/2` blocks START, both ready shows `2/2`, then the
  game starts on both sides.
- Two entities: after both launch, the published state has `paddles` and `balls`
  arrays of two, with separate `scores`/`lives`. Owner launch starts seat 1,
  guest launch starts seat 2.
- Owner move (seat 1) should change `paddles[0]` and leave `paddles[1]`;
  guest move (seat 2) should change `paddles[1]` and leave `paddles[0]`.
  Both clients should show the same two-player HUD (two score/lives panels).
- Stats: `STATE` rate/bytes, `BOARD` only when the brick set changes, `ACTION`
  MOVE rate while a key is held (~30 Hz cap).
- A brick break should produce a state with `boardRev` incremented and the board
  attached; `scores` should split per seat.
- Bring the tab to foreground: rAF is throttled when the document is hidden, which
  looks like a stalled game but is a browser visibility artifact.

## Not covered

Real Free4Talk integration: the production parent origin, the platform's exact
`from`/TCP behavior, and the hosted build. That pass needs a real room and two
participants.