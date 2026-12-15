// The top albums of a period from Spotify: derived from the user's top tracks,
// since the Web API has no "top albums". Needs a Development Mode app whose
// owner has Premium, and a refresh token from `bun run spotify-auth`.

import { PERIODS, type Album, type Music } from './model';

const ACCOUNTS = 'https://accounts.spotify.com/api/token';
const API = 'https://api.spotify.com/v1';

export interface Credentials {
    clientId: string;
    clientSecret: string;
    refreshToken: string;
}

export interface Track {
    album: { id: string; name: string; artists: { name: string }[]; images: { url: string; width: number | null }[] };
}

export const basic = (c: Pick<Credentials, 'clientId' | 'clientSecret'>) => 'Basic ' + btoa(`${c.clientId}:${c.clientSecret}`);

async function accessToken(c: Credentials): Promise<string> {
    const res = await fetch(ACCOUNTS, {
        method: 'POST',
        headers: { Authorization: basic(c), 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: c.refreshToken }),
    });
    const body = (await res.json()) as { access_token?: string; refresh_token?: string; error?: string; error_description?: string };
    if (!res.ok || !body.access_token) throw new Error(`Spotify token ${res.status}: ${body.error_description ?? body.error ?? res.statusText}`);
    // Never log the token itself: this runs in CI
    if (body.refresh_token && body.refresh_token !== c.refreshToken) console.warn('Spotify issued a new refresh token: run `bun run spotify-auth` and update SPOTIFY_REFRESH_TOKEN');
    return body.access_token;
}

// Top tracks (best first) → albums, ranked by how many of their tracks made the list, then by the best one
export function albumsOf(tracks: readonly Track[], limit: number): Album[] {
    const byId = new Map<string, Album & { first: number }>();
    tracks.forEach((t, rank) => {
        const a = byId.get(t.album.id);
        if (a) a.plays++;
        else {
            const image = [...t.album.images].sort((x, y) => (y.width ?? 0) - (x.width ?? 0))[0]?.url ?? null;
            byId.set(t.album.id, { name: t.album.name, artist: t.album.artists.map((x) => x.name).join(', '), plays: 1, image, first: rank });
        }
    });
    return [...byId.values()]
        .sort((a, b) => b.plays - a.plays || a.first - b.first)
        .slice(0, limit)
        .map(({ first: _, ...a }) => a);
}

// The top albums of each time range
export async function topAlbums(c: Credentials, limit: number): Promise<Music> {
    const token = await accessToken(c);
    const albums = await Promise.all(
        PERIODS.map(async (period) => {
            const res = await fetch(`${API}/me/top/tracks?time_range=${period}&limit=50`, { headers: { Authorization: `Bearer ${token}` } });
            const body = (await res.json()) as { items?: Track[]; error?: { message: string } };
            if (!res.ok || !body.items) throw new Error(`Spotify ${res.status}: ${body.error?.message ?? res.statusText}`);
            return albumsOf(body.items, limit);
        }),
    );
    return Object.fromEntries(PERIODS.map((p, i) => [p, albums[i]!])) as Music;
}
