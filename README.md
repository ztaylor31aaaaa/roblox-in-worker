# Roblox in Worker

An experimental Cloudflare Worker-hosted Roblox experience browser.

## Current stage

- Dark launcher UI with Home, Discover, Continue, Profile and Settings pages.
- Cloudflare Worker routes for public Roblox game search, game details and thumbnails.
- Roblox OAuth 2.0 sign-in scaffold using Authorization Code + PKCE.
- No password or `.ROBLOSECURITY` collection.
- Scramjet/Epoxy transport and the actual 3D game runtime are not integrated yet.

## Run locally

```bash
npm install
npm run dev
```

## Deploy

```bash
npx wrangler login
npm run deploy
```

## Configure Roblox sign-in

1. Register an OAuth app in the Roblox Creator Dashboard.
2. Add the deployed site URL with `/` as an allowed redirect URI.
3. Select the `openid` and `profile` scopes.
4. Set the Worker variable `ROBLOX_OAUTH_CLIENT_ID` to the app's client ID.
5. Keep the app registered as a public client and use PKCE. Do not put a client secret in frontend code.

The current sign-in flow keeps the access token in page memory only. It does not persist tokens between reloads.

## Network plan

The two supplied WebSocket URLs are retained as unverified candidate transports:

- `wss://cherrion.top/socket/`
- `wss://anura.pro/`

They are not assumed to be Scramjet/Epoxy-compatible until their protocols and availability are confirmed. Public catalogue requests currently go through the Worker API routes. The next networking milestone is to integrate Scramjet and Epoxy correctly, then investigate the browser runtime separately.

This project is independent and is not affiliated with Roblox.
