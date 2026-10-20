# 0018: Photo storage

Date: 2026-10-21. Status: accepted.

## Context

Ops and agents add photos to bilties and loads (docs/PLAN.md 5.10). The office photographs a load at dispatch and sends it to the destination agent with the manifest and LRs. The owner chose Cloudflare R2 for storage. Photos show goods, people and addresses, so they must stay private. Free hosting wipes the server's disk on every deploy, and development and tests must work without cloud keys.

## Decision

- **One small storage layer** (`apps/api/src/storage/storage.service.ts`) with two drivers:
  - **`s3`**: Cloudflare R2, or any S3-compatible store such as AWS S3 Mumbai at go-live. The bucket stays private. The browser opens files through presigned links that last 15 minutes, or an hour on shared links.
  - **`local`**: files kept on this machine under `STORAGE_LOCAL_DIR`, for development and tests. Its links are HMAC-signed tokens with an expiry. The web app's `/f/[token]` route fetches the file from the API's `/public/files/:token`.
- **Settings:** `STORAGE_DRIVER`, `S3_ENDPOINT`, `S3_REGION`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` in `apps/api/.env`. They are never in git or in chat.
- **Production without `s3`:** the API still starts, so staging keeps working. Photo uploads are refused with a clear message until R2 is connected, because files on a hosted disk would be lost.
- **Uploads:**
  - Photos are shrunk in the browser to 1600 px JPEG, which is a few hundred KB, and sent one per request through a server action (limit 11 MB). The API takes one file of up to 10 MB.
  - It checks the file's own bytes for JPEG, PNG or WebP; the name and the browser's type are not trusted.
- **Keys:** `<tenantId>/photos/<yyyy-mm>/<random uuid>.<ext>`. Keys are made only by the API. The local driver refuses any key outside its folder.
- **Never deleted:** removing a photo marks it removed, with a reason and who removed it, and audits it. The file stays.
- **Shared links:** they show the bilty's or the load's photos without staff names. Public tracking shows no photos.

## Consequences

- Moving from R2 to another S3-compatible store is a settings change.
- Images are served with plain `<img>` tags, since the image optimiser can't fetch short-lived private links.
- Agent-area uploads and POD photos at delivery (3H-2) use the same service.
