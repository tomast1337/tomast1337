// bun src/main.ts [--fixture file.json] [--out dir]
//
// Without --fixture, collects the record from GitHub:
//   GH_LOGIN      whose telemetry (default: tomast1337)
//   GH_TOKEN      a token that may read it
//   TELEMETRY_TZ  IANA time zone for the hours card (default: UTC)
// and, when all are set, the albums collage from Spotify:
//   SPOTIFY_CLIENT_ID, SPOTIFY_CLIENT_SECRET, SPOTIFY_REFRESH_TOKEN
// Writes one SVG per card (music.svg too, with Spotify) and the record itself as telemetry.json.

import { mkdir } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { cssColor } from '@glyph-engine/core';
import { cards, COLS, COVERS, musicCard, ROWS, THEME, type Card } from './cards';
import { covers } from './collage';
import { collect } from './github';
import { topAlbums } from './spotify';
import { renderOnce, type Cell } from './headless';
import type { Telemetry } from './model';
import { frameToSvg, type Look } from './svg';

const CELL: Cell = {
    width: 8.4,
    height: 18,
    fontSize: 14,
    fontFamily: "ui-monospace, SFMono-Regular, 'SF Mono', Menlo, Consolas, 'Liberation Mono', monospace",
};
const LOOK: Look = { cell: CELL, fg: cssColor(THEME.fg), bg: cssColor(THEME.bg), radius: 6 };

async function record(fixture: string | undefined): Promise<Telemetry> {
    if (fixture) return (await Bun.file(fixture).json()) as Telemetry;
    const token = process.env.GH_TOKEN;
    if (!token) throw new Error('GH_TOKEN is not set (or pass --fixture)');
    const t = await collect(process.env.GH_LOGIN || 'tomast1337', token, process.env.TELEMETRY_TZ || 'UTC');
    const { SPOTIFY_CLIENT_ID: clientId, SPOTIFY_CLIENT_SECRET: clientSecret, SPOTIFY_REFRESH_TOKEN: refreshToken } = process.env;
    // A Spotify failure must not hold back the cards: CI keeps the last music card instead
    if (clientId && clientSecret && refreshToken)
        t.music = await topAlbums({ clientId, clientSecret, refreshToken }, COVERS).catch((e) => void console.warn(`music skipped: ${e.message}`));
    return t;
}

const { values } = parseArgs({ options: { fixture: { type: 'string' }, out: { type: 'string', default: 'out' } } });
const out = values.out!;
const t = await record(values.fixture);

await mkdir(out, { recursive: true });
await Bun.write(`${out}/telemetry.json`, JSON.stringify(t, null, 2) + '\n');
const all: Card[] = cards(t);
// 2× the shown size, for sharp covers on high-density screens
if (t.music) all.push(musicCard(t, await covers(t.music.short_term, COVERS, Math.round(15 * CELL.width * 2)), CELL));
for (const card of all) {
    const svg = frameToSvg(renderOnce(card.program, COLS, card.rows ?? ROWS, CELL), LOOK, card.title, card.pictures);
    await Bun.write(`${out}/${card.name}.svg`, svg + '\n');
    console.log(`${out}/${card.name}.svg`);
}
