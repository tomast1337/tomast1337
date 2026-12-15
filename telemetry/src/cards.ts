// The three cards, each a GlyphEngine program over one Telemetry record.
// main() draws the data, cell by cell, like a fragment shader;
// post() draws the frame and the words on top.

import { buffer as B, type Buffer, type Coord, type CellOut, type Program } from '@glyph-engine/core';
import { levels, streaks, total, type Album, type Telemetry } from './model';
import type { Picture } from './svg';

// Wide and short: each card is a banner across the readme
export const COLS = 110;
export const ROWS = 8;

export const THEME = {
    bg: '#0d1117',
    fg: '#c9d1d9',
    dim: '#8b949e',
    faint: '#30363d',
    accent: '#fdb913',
    heat: ['#161b22', '#0e4429', '#006d32', '#26a641', '#39d353'],
} as const;

export interface Card {
    name: string; // file name, without extension
    title: string; // accessible name of the image
    program: Program;
    rows?: number; // when not ROWS
    pictures?: Picture[];
}

const settings = { backgroundColor: THEME.bg, color: THEME.fg };

// -- drawing helpers for post() ---------------------------------------------------

const EIGHTHS_UP = ' ▁▂▃▄▅▆▇█';
const EIGHTHS_RIGHT = ' ▏▎▍▌▋▊▉█';

function write(buf: Buffer, x: number, y: number, text: string, color: string, bold = false, rows = ROWS) {
    B.mergeText({ text, color, fontWeight: bold ? 'bold' : undefined }, x, y, buf, COLS, rows);
}

// A rounded frame on the outer cells, a title on its top edge, a note on its bottom edge
function frame(buf: Buffer, title: string, note: string, rows = ROWS) {
    const c = { color: THEME.faint };
    const [r, b] = [COLS - 1, rows - 1];
    B.mergeRect({ char: '─', ...c }, 1, 0, COLS - 2, 1, buf, COLS, rows);
    B.mergeRect({ char: '─', ...c }, 1, b, COLS - 2, 1, buf, COLS, rows);
    B.mergeRect({ char: '│', ...c }, 0, 1, 1, rows - 2, buf, COLS, rows);
    B.mergeRect({ char: '│', ...c }, r, 1, 1, rows - 2, buf, COLS, rows);
    B.merge({ char: '╭', ...c }, 0, 0, buf, COLS, rows);
    B.merge({ char: '╮', ...c }, r, 0, buf, COLS, rows);
    B.merge({ char: '╰', ...c }, 0, b, buf, COLS, rows);
    B.merge({ char: '╯', ...c }, r, b, buf, COLS, rows);
    write(buf, 2, 0, ` ${title} `, THEME.accent, true, rows);
    write(buf, COLS - 3 - note.length, b, ` ${note} `, THEME.dim, false, rows);
}

const fmt = (v: number) => v.toLocaleString('en-US');
const pad = (label: string, value: string, width: number) => label + value.padStart(width - label.length);

// Linear mix of two "#rrggbb" colours, t in 0..1
function mix(a: string, b: string, t: number): string {
    const p = (s: string, i: number) => parseInt(s.slice(1 + 2 * i, 3 + 2 * i), 16);
    const ch = (i: number) => Math.round(p(a, i) + (p(b, i) - p(a, i)) * t);
    return '#' + [0, 1, 2].map((i) => ch(i).toString(16).padStart(2, '0')).join('');
}

// -- 1. stats: totals, streaks and the contribution calendar ------------------------

export function statsCard(t: Telemetry): Card {
    // The calendar as weeks (columns) of seven days, Sunday on top, like GitHub's.
    // Two days per cell: '▀' takes the upper day as its colour, the lower as background.
    const lv = levels(t.calendar);
    const offset = t.calendar.length ? new Date(t.calendar[0]!.date + 'T00:00:00Z').getUTCDay() : 0;
    const weeks = Math.ceil((lv.length + offset) / 7);
    const level = (week: number, day: number) => lv[week * 7 + day - offset]; // undefined: no such day
    const [x0, y0] = [COLS - 3 - weeks, 2];

    const s = streaks(t.calendar);
    const columns = [
        [['commits', fmt(t.totals.commits)], ['PRs', fmt(t.totals.pullRequests)], ['issues', fmt(t.totals.issues)]],
        [['stars', fmt(t.totals.stars)], ['followers', fmt(t.totals.followers)], ['repos', fmt(t.totals.repos)]],
        [['streak', `${s.current}d`], ['best', `${s.longest}d`], ['total', fmt(total(t.calendar))]],
    ];

    return {
        name: 'stats',
        title: `${t.login}: GitHub stats and contribution calendar`,
        program: {
            settings,
            main(p: Coord, _c, _k, out: CellOut) {
                const [w, r] = [p.x - x0, p.y - y0];
                if (w < 0 || w >= weeks || r < 0 || r > 3) return;
                const [top, bottom] = [level(w, 2 * r), r < 3 ? level(w, 2 * r + 1) : undefined];
                if (top === undefined && bottom === undefined) return;
                out.char = '▀';
                out.color = top === undefined ? THEME.bg : THEME.heat[top]!;
                out.background = bottom === undefined ? THEME.bg : THEME.heat[bottom]!;
            },
            post(_c, _k, buf: Buffer) {
                frame(buf, '~/.git/stats', `updated ${t.generatedAt.slice(0, 10)}`);
                columns.forEach((col, i) =>
                    col.forEach(([label, value], j) => {
                        const x = 3 + 17 * i;
                        write(buf, x, 3 + j, label!, THEME.dim);
                        write(buf, x + label!.length, 3 + j, pad('', value!, 15 - label!.length), THEME.fg, true);
                    }),
                );
                write(buf, x0, 6, 'last 12 months', THEME.dim);
                const legend = 'less █████ more';
                const lx = x0 + weeks - legend.length;
                write(buf, lx, 6, legend, THEME.dim);
                THEME.heat.forEach((color, i) => write(buf, lx + 5 + i, 6, '█', color));
            },
        },
    };
}

// -- 2. languages: commits per primary language, as horizontal bars ---------------
// Two columns of four. Bars on a log scale: one language often has most commits,
// and on a linear scale the rest shrink to slivers. The percentages stay exact.

export function languagesCard(t: Telemetry): Card {
    const MAX = 8;
    const all = t.languages;
    const shown = all.length > MAX ? [...all.slice(0, MAX - 1), { name: 'other', color: null, commits: all.slice(MAX - 1).reduce((s, l) => s + l.commits, 0) }] : all;
    const sum = shown.reduce((s, l) => s + l.commits, 0) || 1;
    const top = Math.log1p(Math.max(1, ...shown.map((l) => l.commits)));
    const [PER, cw, nw, bw, y0] = [4, 54, 13, 29, 2]; // rows per column, column width, name width, bar width, first row
    const at = (x: number, y: number) => {
        const col = Math.floor((x - 3) / cw);
        const row = y - y0;
        return row >= 0 && row < PER && col >= 0 && x >= 3 ? { lang: shown[col * PER + row], i: x - 3 - col * cw - nw } : undefined;
    };

    return {
        name: 'languages',
        title: `${t.login}: commits by language`,
        program: {
            settings,
            main(p: Coord, _c, _k, out: CellOut) {
                const { lang, i } = at(p.x, p.y) ?? {};
                if (!lang || i === undefined || i < 0 || i >= bw) return;
                // Length in eighths of a cell, the longest bar filling the width
                const fill = Math.round(((Math.log1p(lang.commits) / top) * bw - i) * 8);
                if (fill <= 0) {
                    out.char = '─';
                    out.color = THEME.faint;
                } else {
                    out.char = EIGHTHS_RIGHT[Math.min(8, fill)]!;
                    out.color = lang.color ?? THEME.dim;
                }
            },
            post(_c, _k, buf: Buffer) {
                frame(buf, '~/.local/share/languages', 'by commits, log scale · last 12 months');
                shown.forEach((l, j) => {
                    const [x, y] = [3 + cw * Math.floor(j / PER), y0 + (j % PER)];
                    const name = l.name.length > 12 ? l.name.slice(0, 11) + '…' : l.name;
                    write(buf, x, y, name, THEME.fg);
                    write(buf, x + nw + bw + 1, y, `${((100 * l.commits) / sum).toFixed(1)}%`.padStart(6), THEME.dim);
                });
                if (!shown.length) write(buf, 3, y0, 'no commits yet', THEME.dim);
            },
        },
    };
}

// -- 3. hours: commits by local hour, as vertical bars ----------------------------

export function hoursCard(t: Telemetry): Card {
    const [H, BW, STEP] = [5, 3, 4]; // bar height in rows, bar width and pitch in cells
    const span = 24 * STEP - (STEP - BW);
    const [x0, base] = [Math.floor((COLS - span) / 2), 1 + H - 1]; // first bar column, bottom bar row
    const top = Math.max(1, ...t.hours);
    const peak = t.hours.indexOf(Math.max(...t.hours));
    const hh = (h: number) => String(h).padStart(2, '0');

    return {
        name: 'hours',
        title: `${t.login}: commits by hour of day`,
        program: {
            settings,
            main(p: Coord, _c, _k, out: CellOut) {
                const d = p.x - x0;
                const r = base - p.y; // row counted from the bottom
                if (d < 0 || d >= span || d % STEP >= BW || r < 0 || r >= H) return;
                const v = t.hours[Math.floor(d / STEP)]! / top; // 0..1
                const fill = Math.round((v * H - r) * 8); // eighths of this cell
                if (fill > 0) {
                    out.char = EIGHTHS_UP[Math.min(8, fill)]!;
                    out.color = mix(THEME.faint, THEME.accent, 0.25 + 0.75 * v);
                } else if (r === 0) {
                    out.char = '▁';
                    out.color = THEME.faint;
                }
            },
            post(_c, _k, buf: Buffer) {
                frame(buf, '~/.cache/hours', `peak ${hh(peak)}:00 · ${t.timeZone}`);
                for (let h = 0; h < 24; h += 3) write(buf, x0 + STEP * h, base + 1, hh(h), THEME.dim);
            },
        },
    };
}

// -- 4. music: a row of covers, then the top albums of three time ranges ----------

export const COVERS = 6;
const [CW, CH, GAP, MUSIC_ROWS] = [15, 7, 2, 17]; // cover size in cells (square at 8.4 × 18 px), gap, card height

// name · artist, cut to w characters; returned as the two differently coloured parts
export function albumLine(a: Album, w: number): [string, string] {
    if (a.name.length >= w) return [a.name.slice(0, w - 1) + '…', ''];
    const rest = ` · ${a.artist}`;
    return [a.name, a.name.length + rest.length <= w ? rest : rest.slice(0, w - a.name.length - 1) + '…'];
}

// covers: data URIs of the top COVERS albums of the last 4 weeks; cell: the cell size in px
export function musicCard(t: Telemetry, covers: readonly string[], cell: { width: number; height: number }): Card {
    const music = t.music!;
    const x0 = Math.floor((COLS - (COVERS * CW + (COVERS - 1) * GAP)) / 2);
    const columns = [
        ['last 4 weeks', music.short_term],
        ['last 6 months', music.medium_term],
        ['last year', music.long_term],
    ] as const;
    const [colW, ty] = [33, 2 + CH + 1]; // column width, header row

    return {
        name: 'music',
        title: `${t.login}: top albums on Spotify`,
        rows: MUSIC_ROWS,
        pictures: covers.map((href, i) => ({
            x: (x0 + i * (CW + GAP)) * cell.width,
            y: 2 * cell.height,
            w: CW * cell.width,
            h: CH * cell.height,
            href,
        })),
        program: {
            settings,
            main() {},
            post(_c, _k, buf: Buffer) {
                frame(buf, '~/.config/spotify', 'top albums, from top tracks · spotify', MUSIC_ROWS);
                columns.forEach(([label, albums], j) => {
                    const x = 4 + (colW + 2) * j;
                    write(buf, x, ty, label, THEME.accent, true, MUSIC_ROWS);
                    albums.slice(0, 5).forEach((a, i) => {
                        const [name, rest] = albumLine(a, colW - 2);
                        write(buf, x, ty + 1 + i, `${i + 1}`, THEME.dim, false, MUSIC_ROWS);
                        write(buf, x + 2, ty + 1 + i, name, THEME.fg, false, MUSIC_ROWS);
                        if (rest) write(buf, x + 2 + name.length, ty + 1 + i, rest, THEME.dim, false, MUSIC_ROWS);
                    });
                });
            },
        },
    };
}

// -- 0. header: name and tagline, the readme's title ------------------------------

const NAME = 'Nicolas Vyčas Nery';
const TAGLINE = 'Software engineer · Rio de Janeiro';

export function headerCard(t: Telemetry): Card {
    const rows = 4;
    const centre = (s: string) => Math.floor((COLS - s.length) / 2);
    return {
        name: 'header',
        title: `${NAME}, ${TAGLINE}`,
        rows,
        program: {
            settings,
            main() {},
            post(_c, _k, buf: Buffer) {
                frame(buf, '~/.profile', `github.com/${t.login}`, rows);
                write(buf, centre(NAME), 1, NAME, THEME.accent, true, rows);
                write(buf, centre(TAGLINE), 2, TAGLINE, THEME.dim, false, rows);
            },
        },
    };
}

export const cards = (t: Telemetry): Card[] => [headerCard(t), statsCard(t), languagesCard(t), hoursCard(t)];
