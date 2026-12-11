# INFINIVERSE hovercraft adaptation

This local experiment uses Bruno Simon's folio-2025 (upstream commit
70764a94756cc4de564e493c8ba46c4b5fe03ed1). The original attribution and
[MIT license](license.md) are retained. This adaptation uses the released
client and local assets. The private server is not configured.

Run the following inside the `open-world` directory of the GitHub branch.

```sh
cp .env.example .env.local
pnpm install --frozen-lockfile
pnpm dev -- --port 4180
```

WASD and the arrow keys drive, Shift boosts, E interacts, B brakes, R
respawns, and M opens the map. The map can fast-travel to each district or
plan a route. Run `pnpm build` to create the production bundle and
`node scripts/check-frontier-landmarks.mjs` to check terrain, routes,
activities, and population streaming.

The [population notes](PHASE_2_4_POPULATION.md) list the resident routes and
where to find them in the game.

Free-roam action adds up to 80 extra explosive crates across dry land. Nearby
blasts occur every 3–5 seconds where land is available, triggering an added crate
when possible. Added crates replenish after 20 seconds once the player is at
least 10 units away; original achievement crates retain their normal behaviour.
