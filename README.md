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

Run `npm run dev:api` alongside `VITE_API_BASE=/api npm run dev` and visit [localhost:5173/login](http://localhost:5173/login). If you use a different frontend address, set `DTP_MIX_ORIGIN` to its exact origin. The local API saves the catalog, uploaded media, and admin sessions to `api/.local-data/` (git-ignored), so uploads survive restarts and code changes. Delete that folder to start fresh, or set `DTP_MIX_DATA_DIR` to use a different location. The e2e tests set `DTP_MIX_EPHEMERAL=1` and never touch it. It is for development only.

Once signed in, `/settings` edits the artist profile and site appearance, `/upload` sends MP3 audio to storage, and `/library` manages drafts and releases. Choose **Public** on upload to publish a track immediately; **Draft** keeps the audio private.

- **Settings**: the artist name, location, biography, artist links, and a profile picture and banner you upload from your device (JPEG, PNG, or WebP up to 10 MB). Saving applies them to the public artist page.
- **Upload**: the MP3 plus optional cover artwork, title, genre, type (DJ mix or single), description, visibility, and download permission. A background worker then verifies the audio and generates a waveform from the decoded MP3, so track pages show peaks shortly after saving.
- **Library**: edit track details in a modal, reorder with the arrow buttons, publish or unpublish with the eye toggle, and delete after a second confirmation click. Slug URLs stay fixed after creation so shared links never break.

## Public catalog API

Copy `web/.env.example` to `web/.env.local` and set `VITE_API_BASE=/api` (or a full catalog API base URL). The frontend expects JSON from `GET /profile`, `/settings/public`, `/tracks`, and `/tracks/:slug`, with shapes defined in `packages/shared/src/index.ts`. The track list is returned in display order. A `404` on the track endpoint means the track is unavailable publicly. The waveform URL is optional and returns a JSON array of normalized amplitudes (0–1). Audio files should be served with HTTP range support. For a cross-origin API or waveform file, configure CORS for the site origin.

## Deploy to AWS

The AWS stack serves the live catalog and admin tools over HTTPS from private S3 buckets, CloudFront, API Gateway, Lambda, and DynamoDB. See [AWS deployment](docs/DEPLOYMENT.md) for account setup, manual deployment, and GitHub Actions.

Uploaded tracks stream the original MP3. Waveforms are generated automatically from the decoded audio during upload processing. Post-upload editing, reordering, publish/unpublish, and deletion are in; the remaining V1 items are AWS deployment against a live account.
