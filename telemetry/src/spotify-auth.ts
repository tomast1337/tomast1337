// One-time, on your machine: authorize the Spotify app and print a refresh token.
//   SPOTIFY_CLIENT_ID=… SPOTIFY_CLIENT_SECRET=… bun run spotify-auth
// The app's redirect URI must be http://127.0.0.1:8888/callback

import { basic } from './spotify';

const { SPOTIFY_CLIENT_ID: clientId, SPOTIFY_CLIENT_SECRET: clientSecret } = process.env;
if (!clientId || !clientSecret) throw new Error('set SPOTIFY_CLIENT_ID and SPOTIFY_CLIENT_SECRET');

const REDIRECT = 'http://127.0.0.1:8888/callback';
const state = crypto.randomUUID();

const server = Bun.serve({
    hostname: '127.0.0.1',
    port: 8888,
    async fetch(req) {
        const url = new URL(req.url);
        if (url.pathname !== '/callback') return new Response('not found', { status: 404 });
        if (url.searchParams.get('state') !== state) return new Response('state mismatch', { status: 400 });
        const code = url.searchParams.get('code');
        if (!code) return new Response(`denied: ${url.searchParams.get('error')}`, { status: 400 });

        const res = await fetch('https://accounts.spotify.com/api/token', {
            method: 'POST',
            headers: { Authorization: basic({ clientId, clientSecret }), 'Content-Type': 'application/x-www-form-urlencoded' },
            body: new URLSearchParams({ grant_type: 'authorization_code', code, redirect_uri: REDIRECT }),
        });
        const body = (await res.json()) as { refresh_token?: string; error_description?: string };
        setTimeout(() => server.stop(), 100);
        if (!body.refresh_token) {
            console.error(`token exchange failed: ${body.error_description ?? res.status}`);
            return new Response('token exchange failed, see the terminal', { status: 500 });
        }
        console.log(`\nSPOTIFY_REFRESH_TOKEN=${body.refresh_token}\n\nSave it as a repository secret; it lasts 180 days.`);
        return new Response('Done: the refresh token is in the terminal. You can close this tab.');
    },
});

const q = new URLSearchParams({ client_id: clientId, response_type: 'code', redirect_uri: REDIRECT, scope: 'user-top-read', state });
console.log(`Open this URL and approve:\nhttps://accounts.spotify.com/authorize?${q}`);
