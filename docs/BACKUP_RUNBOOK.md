# Backup & Restore Runbook

For a donation platform, the database is the single highest-risk asset: it holds
donation records (legal/tax documents source), donor PII, and all admin-managed
content. This runbook covers what is backed up, how, and how to restore.

## What must survive a disaster

| Data | Where it lives | Loss tolerance |
|---|---|---|
| Donations (amounts, donor details, gateway refs, receipts) | Postgres `donations`, `stripe_event_records` | **Zero** — legal/tax records |
| Admin content (campaigns, settings, CMS, FAQs, registration info) | Postgres (various tables) | Hours |
| Campaign / uploaded images | Cloudflare R2 bucket | Days (re-uploadable) |
| Application code & config | Git + env vars in Render/Vercel dashboards | n/a |

Payment truth also lives in the Stripe/Cashfree dashboards — donations can be
reconciled from gateway exports if the worst happens, but donor consent
choices, campaign attribution, and receipt history cannot.

## Automated backups (set up once)

### Neon Postgres (production DB)
1. Neon keeps **point-in-time restore (PITR)** history automatically. In the
   Neon console → Branches → set the history retention window (7 days on free,
   up to 30 on paid). Verify it is enabled — this is the primary recovery tool.
2. Belt-and-braces logical dump to object storage, daily:
   ```bash
   pg_dump "$DATABASE_URL" --format=custom --no-owner \
     --file="backup-$(date +%F).dump"
   # push to a private R2/S3 bucket:
   aws s3 cp backup-$(date +%F).dump s3://ysf-db-backups/ --endpoint-url "$R2_ENDPOINT"
   ```
   Run via a scheduled GitHub Action or Render cron job. Keep 30 daily + 12
   monthly. The bucket must NOT be the same account/credentials as the app's
   image bucket (a compromised app key must not reach backups).
3. Encrypt at rest (R2/S3 server-side is fine) and restrict the bucket to a
   dedicated backup credential.

### R2 images
Enable object versioning on the images bucket, or run a weekly `rclone sync`
to a second bucket. Images are also re-derivable from admins' originals — low
priority compared to the DB.

## Restore procedures

### Scenario A — bad deploy / bad migration (most common)
1. Stop the backend (Render: suspend service).
2. Neon console → Restore branch to timestamp just before the incident (PITR).
3. Point `SPRING_DATASOURCE_URL` at the restored branch, start the backend.
4. Reconcile any donations made between snapshot and restore from the
   Stripe/Cashfree dashboards (webhook replays: both gateways can re-send).

### Scenario B — full database loss
1. Create a fresh Neon database.
2. `pg_restore --no-owner --dbname "$NEW_DATABASE_URL" backup-YYYY-MM-DD.dump`
3. Flyway: the dump includes `flyway_schema_history`, so the app boots without
   re-running migrations. (If restoring into a pre-created schema instead, see
   the Neon note in the deploy docs — a schema without Flyway history fails
   fast and rolls back, by design.)
4. Reconcile the gap from gateway dashboards as in Scenario A.

### Scenario C — single-table mistake (e.g. admin bulk-deleted campaigns)
Restore the dump to a scratch database, `pg_dump --table=<table>` from it, and
apply to production inside a transaction. Never restore whole dumps over a
live production DB for a single-table fix.

## Verification (quarterly)
A backup that has never been restored is a hope, not a backup.
- Restore the latest dump into a scratch Neon branch.
- Run the backend against it with `mvn spring-boot:run` and confirm:
  campaigns render, a test donation record's receipt PDF downloads, admin
  login works.
- Record the drill date below.

| Drill date | Dump date | Restored OK? | Notes |
|---|---|---|---|
| _(none yet)_ | | | |

## Explicitly out of scope
- Card data: never stored anywhere (gateway tokenization) — nothing to back up.
- Secrets: live in Render/Vercel env settings; keep an encrypted copy in the
  org password manager, never in this repo.
