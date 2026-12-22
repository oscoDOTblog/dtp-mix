# dtp-mix

DTP Mix is a single-artist music site built with Vue 3, Vite, TypeScript, Vue Router, and Pinia. It has a public artist archive, shareable track pages, and admin tools for uploading and managing releases, with a persistent player adapted from [DTP Tunes](https://github.com/oscoDOTblog/dtp-tunes/tree/49c1cae/web/src/components/player). The UI uses the installed `sao-motion-lab-web` skill's light and dark tokens.

![Playing the latest track, seeking on its waveform, and opening its track page while the audio continues](docs/media/playback.gif)

## Features

### Archive

Releases are listed with artwork, genre, date, and a waveform you can seek on once the track is playing. Tabs filter the list by **Mixes** and **Singles**. When a track has featured artists, they replace the artist line on its card, its track page, and in the player. The player keeps going as you move between pages.

![Track archive with All, Mixes, and Singles tabs and a single by two artists playing](docs/media/archive.png)

### Track pages

Every release has its own link. **Share** opens the device's share sheet, or copies the link where there isn't one. **Download** appears only when the artist allows it.

![Track page with artwork, details, and a waveform showing playback progress](docs/media/track.png)

The layout adapts to phones:

<p>
  <img src="docs/media/mobile-home.png" width="300" alt="Artist page on a phone" />
  <img src="docs/media/mobile-track.png" width="300" alt="Track page on a phone with Share and Download buttons" />
</p>

### Light, dark, and accent colors

Visitors can switch between light and dark and pick an accent: the site default, mint, ice blue, or violet. Both choices are saved in their browser.

![Changing the accent color and switching from dark to light mode](docs/media/appearance.gif)

### Admin tools

**Upload** an MP3 with its artwork and details. Publishing opens the finished track page, with a waveform generated from the audio.

![Filling in the upload form, publishing a single, and landing on its track page](docs/media/upload.gif)

**Library** reorders, publishes, edits, and deletes tracks.

![Moving a track up, publishing a draft, and opening the track editor](docs/media/library.gif)

**Settings** edits the artist profile, images, links, and site appearance.

![Artist profile settings with name, location, biography, images, and links](docs/media/settings.png)

See [Admin sign-in locally](#admin-sign-in-locally) to try these on your machine.

## Run locally

Use Node.js 22.12+ (or 24+) and npm:

```sh
npm install
npm run dev
```

The default demo has three short synthesized audio sketches, artwork, and precomputed waveforms. It runs without credentials or AWS services. Open `/` for the archive or `/track/after-hours-vol-01` for a shareable track page.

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
- **Upload**: the MP3 plus optional cover artwork, title, genre, featured artists, type (mix or single), description, visibility, and download permission. A background worker then verifies the audio and generates a waveform from the decoded MP3, so track pages show peaks shortly after saving. Without a cover file, artwork embedded in the MP3 is used.
- **Library**: edit track details and cover artwork in a modal, reorder with the arrow buttons, publish or unpublish with the eye toggle, and delete after a second confirmation click. Draft artwork stays private, so covers appear in the list once a track is published. Slug URLs stay fixed after creation so shared links never break.

## Public catalog API

Copy `web/.env.example` to `web/.env.local` and set `VITE_API_BASE=/api` (or a full catalog API base URL). The frontend expects JSON from `GET /profile`, `/settings/public`, `/tracks`, and `/tracks/:slug`, with shapes defined in `packages/shared/src/index.ts`. The track list is returned in display order. A `404` on the track endpoint means the track is unavailable publicly. The waveform URL is optional and returns a JSON array of normalized amplitudes (0–1). Audio files should be served with HTTP range support. For a cross-origin API or waveform file, configure CORS for the site origin.

## Deploy to AWS

The AWS stack serves the live catalog and admin tools over HTTPS from private S3 buckets, CloudFront, API Gateway, Lambda, and DynamoDB. See [AWS deployment](docs/DEPLOYMENT.md) for account setup, manual deployment, and GitHub Actions.

Uploaded tracks stream the original MP3. Waveforms are generated automatically from the decoded audio during upload processing. Post-upload editing, reordering, publish/unpublish, and deletion are in; the remaining V1 items are AWS deployment against a live account.
