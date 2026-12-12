# dtp-mix

DTP Mix is a single-artist music site built with Vue 3, Vite, TypeScript, Vue Router, and Pinia. The first slice is the public artist archive and shareable track pages, with a persistent player adapted from [DTP Tunes](https://github.com/oscoDOTblog/dtp-tunes/tree/49c1cae/web/src/components/player). The UI uses the installed `sao-motion-lab-web` skill's light and dark tokens.

## Run locally

Use Node.js 22.12+ (or 24+) and npm:

```sh
npm install
npm run dev
```

The default demo has three short synthesized audio sketches, artwork, and precomputed waveforms. It runs without credentials or AWS services. Open `/` for the archive or `/track/after-hours-vol-01` for a shareable track page.

```sh
npm run build
npx playwright install chromium
npm test
```

## Connect a public catalog

Copy `web/.env.example` to `web/.env.local` and set `VITE_API_BASE=/api` (or a full catalog API base URL). The frontend expects JSON from `GET /profile`, `/settings/public`, `/tracks`, and `/tracks/:slug`, with shapes defined in `packages/shared/src/index.ts`. The track list is returned in display order. A `404` on the track endpoint means the track is unavailable publicly. The waveform URL is optional and returns a JSON array of normalized amplitudes (0–1). Audio files should be served with HTTP range support. For a cross-origin API or waveform file, configure CORS for the site origin.

Deploy the contents of `web/dist` to a static host. Configure client-side route fallback to `index.html` for `/track/*` and other SPA paths, leaving asset and API responses intact.

Admin sign-in, settings and library editing, direct S3 uploads, automated waveform processing, and AWS infrastructure are subsequent V1 milestones.
