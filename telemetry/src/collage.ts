// Album covers for the music card. A missing cover becomes a dark tile with the names on it.

import sharp from 'sharp';
import type { Album } from './model';
import { THEME } from './cards';

const esc = (s: string) => s.replace(/[&<>"]/g, (ch) => `&#${ch.charCodeAt(0)};`);
const clip = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1) + '…' : s);

function placeholder(a: Album | undefined, size: number): Buffer {
    const lines = a ? [clip(a.name, 22), clip(a.artist, 22)] : [];
    const text = lines
        .map((l, i) => `<text x="50%" y="${50 + (i - 0.5) * 9}%" fill="${i ? THEME.dim : THEME.fg}">${esc(l)}</text>`)
        .join('');
    return Buffer.from(
        `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}"><rect width="100%" height="100%" fill="${THEME.heat[0]}"/>` +
            `<g font-family="monospace" font-size="${size / 14}" text-anchor="middle" dominant-baseline="central">${text}</g></svg>`,
    );
}

async function tile(a: Album | undefined, size: number): Promise<Buffer> {
    if (a?.image) {
        try {
            const res = await fetch(a.image);
            if (res.ok) return await sharp(Buffer.from(await res.arrayBuffer())).resize(size, size, { fit: 'cover' }).removeAlpha().toBuffer();
        } catch {
            // fall through to the placeholder
        }
    }
    return sharp(placeholder(a, size)).resize(size, size).png().toBuffer();
}

// The first n covers as JPEG data URIs, size px square
export async function covers(albums: readonly Album[], n: number, size: number): Promise<string[]> {
    return Promise.all(
        Array.from({ length: n }, async (_, i) => {
            const jpeg = await sharp(await tile(albums[i], size)).jpeg({ quality: 80, mozjpeg: true }).toBuffer();
            return `data:image/jpeg;base64,${jpeg.toString('base64')}`;
        }),
    )
}
