# AWS deployment

`api/serverless.yml` assembles a separate CloudFormation stack for each stage (`dtp-mix-dev` or `dtp-mix-prod`). The web and media buckets block public S3 access. CloudFront reads them through Origin Access Control and routes `/api/*` to the same stage’s HTTP API with caching disabled. Admin sessions use hashed tokens in the DynamoDB table and the Lambda checks the browser’s `Origin` against the stage’s site URL.

The site reads its profile, settings, and published tracks from DynamoDB. A fresh stage has the default artist profile and an empty catalog. `/demo/*` still serves the starter banner and a small audio fixture used by the deploy smoke test; uploaded releases use `/media/*` under the `public/media/` prefix, and uploaded profile and banner images use `/media/profile/`.

The upload UI sends an MP3 of up to 500 MB straight to S3 using a signed POST that expires after 15 minutes and limits the object key and file size, with optional cover artwork (JPEG, PNG, or WebP up to 10 MB). The API checks the staged size and reads bounded ranges to verify MPEG Layer III headers, then pins that S3 version and enqueues the upload on SQS. A background Lambda (2 GB, up to 15 minutes) copies the original to `private/tracks/`; a public release also gets a CloudFront-readable copy; then it decodes the MP3 with an embedded wasm decoder and writes a ~512-bucket waveform JSON next to it. DynamoDB records completion atomically with the track and its slug. Drafts have neither a public copy nor a public API response. The browser supplies duration from media metadata where available, with a server-side MP3 estimate as a fallback. Repeated worker failures go to the stage’s `failed-uploads` dead-letter queue.

Editing reuses the same signed-upload checks for images: `POST /api/admin/images` grants a staging upload and `.../complete` verifies the magic bytes, reserves a versioned name (`profile-v<n>`), and copies it to `public/media/profile/` so the CDN never serves stale art. Publishing a draft copies its audio, artwork, and waveform to the public prefixes; unpublishing reverses that, keeps private copies, and issues a CloudFront invalidation for `/media/tracks/<id>*`. Deleting removes the track, its slug, and every stored copy. Public media responses use a one-day cache TTL, so an unpublish takes effect within a day even without the invalidation.

Staging and private originals have no CloudFront read grant. Staging objects expire after two days, and media versioning is enabled. S3 accepts browser POSTs from the configured custom domain, or HTTPS `*.cloudfront.net` for stacks using their generated distribution hostname. The signed POST is still required. Removing the CloudFormation stack retains both buckets and DynamoDB; retained resources can still incur charges.

## First deployment

1. Install the AWS CLI and `npm ci`. Select the AWS profile/account and region for this stage. `AWS_REGION` defaults to `us-east-2` (Ohio); keep an existing stage in its original region.
2. Generate an admin password hash with `npm run --silent hash-password -w api` (see the [local sign-in instructions](../README.md#admin-sign-in-locally)). In the deployment region, create a Parameter Store `SecureString` at `/dtp-mix/dev/admin-password-hash` or `/dtp-mix/prod/admin-password-hash`, using the default AWS-managed SSM key. Store the hash as its value. To use another path, set `DTP_MIX_PASSWORD_PARAMETER`.
3. Authenticate Serverless Framework v4 locally or set a `SERVERLESS_ACCESS_KEY` or `SERVERLESS_LICENSE_KEY`. Use AWS credentials authorized to deploy the stack and write the website and demo assets.
4. Run:

   ```sh
   npm run deploy:aws -- dev
   ```

   Use `prod` for production. The script checks that the SSM parameter exists, builds the site, deploys the stage, uploads the static assets, and checks the resulting HTTPS URL. The checks cover a direct track link, missing assets, same-origin auth, live catalog reads, and HTTP byte ranges for MP3s. To repeat them separately:

   ```sh
   bash scripts/smoke-aws.sh https://your-site.example
   ```

The default site URL is the distribution’s `cloudfront.net` hostname. For a custom domain, supply `DTP_MIX_SITE_DOMAIN` and `DTP_MIX_CERTIFICATE_ARN` together. The ACM certificate must cover the domain and be in `us-east-1`, even if the stack is in another region. Create a DNS alias to the `DistributionDomain` stack output (Route 53 Alias A/AAAA, or a CNAME for a subdomain with another provider). The deploy script can test the alias against the distribution before DNS propagates.

To opt in to an AWS Budget, set `DTP_MIX_BUDGET_EMAIL` for one stage. The template adds an **account-wide** monthly $10 cost budget with alerts at 80% actual and 100% forecast. It does not cap spend.

## GitHub Actions and OIDC

Pull requests and pushes to `main` run checks, including Playwright, without AWS or Serverless credentials. Development deployment is opt-in on pushes to `main`; production is a manual workflow run from `main`. The deploy job packages and lints the CloudFormation template before assuming the AWS role.

Create GitHub environments named `development` and `production`. Restrict them to `main` and configure required reviewers for `production`. Configure the AWS IAM GitHub OIDC provider (`token.actions.githubusercontent.com` with audience `sts.amazonaws.com`) and one deploy role per environment. Restrict the trust policy to the audience and the exact subject:

| Environment | JWT `sub` |
| --- | --- |
| `development` | `repo:oscoDOTblog/dtp-mix:environment:development` |
| `production` | `repo:oscoDOTblog/dtp-mix:environment:production` |

Set `AWS_DEPLOY_ROLE_ARN` as an environment variable and add `SERVERLESS_ACCESS_KEY` or `SERVERLESS_LICENSE_KEY` as an environment secret. The deploy role needs CloudFormation and the permissions required to create/update the stack's resources (plus IAM/Lambda execution role setup), access to the Serverless artifact bucket, `ssm:GetParameter` on the stage’s password parameter, and upload access to the two stage buckets. The deployed Lambda itself is scoped to the stage’s DynamoDB table and password parameter.

Set any stage overrides (`AWS_REGION`, `DTP_MIX_PASSWORD_PARAMETER`, `DTP_MIX_SITE_DOMAIN`, `DTP_MIX_CERTIFICATE_ARN`, or `DTP_MIX_BUDGET_EMAIL`) as environment variables. When setup is complete, set repository variable `DTP_MIX_AWS_DEV_ENABLED` or `DTP_MIX_AWS_PROD_ENABLED` to `true` for the environments you want to deploy.
