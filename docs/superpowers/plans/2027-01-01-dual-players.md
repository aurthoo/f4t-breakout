# Plan — dual-player Breakout (shared arena, per-player paddle + ball)

Branch: `feat/dual-players`

- [ ] 1. Pure world: two paddles/balls, per-seat score/lives, shared bricks, own-paddle deflection, per-ball loss, win/draw, level-up/serve/launch. Add/update `tests/breakout.test.ts`, run Vitest.
- [ ] 2. Protocol: new state/result/action `seat` fields, validation and `encodeAction` seat, update `tests/protocol.test.ts`, run suite.
- [ ] 3. Game: render two paddles/balls/trails, two HUD score/lives panels, per-seat input/launch/continue, owner `applyAction` seats, guest paddle prediction, result overlay with both scores/rematch/best.
- [ ] 4. App/lobby/CSS: remote action seat validation, lobby copy for two balls/players, HUD/overlay styles, build/lint.
- [ ] 5. Verify full suite and two-client harness (owner seat 1, guest seat 2, distinct entities, HUD convergence, board sync). Update AGENTS.md/version if needed; report and leave commit decision to the owner.