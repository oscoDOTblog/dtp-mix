# dtp-mix

DTP Mix is a single-artist music site built with Vue 3, Vite, TypeScript, Vue Router, and Pinia. The first slice is the public artist archive and shareable track pages, with a persistent player adapted from [DTP Tunes](https://github.com/oscoDOTblog/dtp-tunes/tree/49c1cae/web/src/components/player). The UI uses the installed `sao-motion-lab-web` skill's light and dark tokens.

## Run locally

Use Node.js 22.12+ (or 24+) and npm:

```sh
npm install
npm run dev
```

The default demo has three short synthesized audio sketches, artwork, and precomputed waveforms. It runs without credentials or AWS services. Open `/` for the archive or `/track/after-hours-vol-01` for a shareable track page.

The palette button beside the light/dark switch offers the site default, mint, ice blue, and violet. Each visitor's palette and light/dark selections are saved independently in their browser.

```sh
npm run build
npm run typecheck
npx playwright install chromium
npm test
```

## Admin sign-in locally

Copy `api/.env.example` to `api/.env`. Generate a password hash (zsh example), then put the output in `DTP_MIX_ADMIN_PASSWORD_HASH` in `api/.env`:

```sh
read -rs 'password?Admin password: '
printf '%s' "$password" | npm run --silent hash-password -w api
unset password
```

Run `npm run dev:api` alongside `npm run dev` and visit [localhost:5173/login](http://localhost:5173/login). If you use a different frontend address, set `DTP_MIX_ORIGIN` to its exact origin. The local API stores sessions in memory and forgets them when restarted. `/settings` checks the session before opening and supports sign-out.

## Connect a public catalog

Copy `web/.env.example` to `web/.env.local` and set `VITE_API_BASE=/api` (or a full catalog API base URL). The frontend expects JSON from `GET /profile`, `/settings/public`, `/tracks`, and `/tracks/:slug`, with shapes defined in `packages/shared/src/index.ts`. The track list is returned in display order. A `404` on the track endpoint means the track is unavailable publicly. The waveform URL is optional and returns a JSON array of normalized amplitudes (0–1). Audio files should be served with HTTP range support. For a cross-origin API or waveform file, configure CORS for the site origin.

Deploy the contents of `web/dist` to a static host. Configure client-side route fallback to `index.html` for `/track/*` and other SPA paths, leaving asset and API responses intact.

`api/serverless.yml` defines the auth Lambda, HTTP API routes, and DynamoDB session table. It takes a `siteOrigin` parameter (the exact public HTTPS origin) and a `passwordParameter` parameter (the absolute path to an SSM `SecureString` holding the scrypt hash). Forward `/api/auth/*` to the HTTP API on the same public site origin with caching disabled, preserving `Origin`, `Cookie`, and `Set-Cookie`. Production cookies are HTTP-only, secure, and valid for seven days; DynamoDB stores token hashes and expires them with TTL.

Profile and library editing, direct S3 uploads, automated waveform processing, and the rest of the AWS hosting stack are subsequent V1 milestones.
