# telemetry

The cards on the profile README, rendered by [GlyphEngine](https://github.com/tomast1337/GlyphEngine) in CI.

```
github.ts   GitHub GraphQL  → Telemetry record
model.ts    the record, and what derives from it (streaks, heat levels)
cards.ts    record → GlyphEngine programs (main() draws the data, post() the words)
headless.ts program → one frame, no screen
svg.ts      frame → SVG (blocks as rects, box lines as strokes, the rest as text)
spotify.ts  Spotify         → top albums of 4 weeks, 6 months, a year, from top tracks
collage.ts  albums          → cover images for the music card
main.ts     glue: record → one SVG per card
```

```sh
bun install
bun run preview                                  # fixture.json → preview/
GH_TOKEN=$(gh auth token) bun src/main.ts        # real data → out/
bun run spotify-auth                             # once: Spotify refresh token, see src/spotify-auth.ts
```

The workflow (`.github/workflows/telemetry.yml`) runs daily and force-pushes the SVGs to the `telemetry` branch.
