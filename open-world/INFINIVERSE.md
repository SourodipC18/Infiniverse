# INFINIVERSE hovercraft adaptation

This local experiment uses Bruno Simon's folio-2025 (upstream commit
70764a94756cc4de564e493c8ba46c4b5fe03ed1). The original attribution and
[MIT license](license.md) are retained. This adaptation uses the released
client and local assets. The private server is not configured.

Run `pnpm install --frozen-lockfile`, followed by `pnpm build` or
`pnpm dev -- --port 4180`. WASD and arrows drive, Shift applies thrust
toward 500 km/h, E interacts, R respawns, and Escape opens or closes the
upstream menu. The hovercraft body rides on the upstream vehicle's physics.
This experiment is separate from the Twilight Island build.

Free-roam action adds up to 80 extra explosive crates across dry land. Nearby
blasts occur every 3–5 seconds where land is available, triggering an added crate
when possible. Added crates replenish after 20 seconds once the player is at
least 10 units away; original achievement crates retain their normal behaviour.
