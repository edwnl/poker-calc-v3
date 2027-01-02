# Poker

Settles poker games in AUD and tracks results over time. Anyone can view results and use the calculator. Saving, editing and deleting games takes the admin password.

Next.js, MongoDB and Docker Compose.

## Run locally

```sh
cp .env.example .env   # set ADMIN_PASSWORD
docker compose up --build
```

Open http://localhost:3000. Set `APP_PORT` if that port is taken.

For development, run only the database in Docker:

```sh
docker compose up -d mongo
npm install
npm run dev
```

Leave `CLOUD_MONGODB_URI` blank for development, so test games never reach the real backup.

## Deploy on Dokploy

1. Import the existing games into your **cloud** MongoDB, from your computer:

   ```sh
   MONGODB_URI="<cloud connection string>" npm run import -- data/history.json
   ```

2. In Dokploy, create a **Compose** service from this repository, using `docker-compose.yml`.
3. Set `ADMIN_PASSWORD` (long and random) and `CLOUD_MONGODB_URI` under **Environment**.
4. Under **Domains**, point your domain at service `app`, port `3000`, with HTTPS on.
5. Allow your server's IP address in the cloud database's network access list.
6. Deploy. The first start finds an empty local database and restores everything from the cloud.

`data/` is ignored by git because it holds real names and results.

## How the data is kept safe

- The app reads from and writes to MongoDB in Docker Compose.
- After every save, and on every start, all data is copied to the cloud database. If that fails, it retries every minute. Admins see the backup status in the Admin popup.
- With cloud backups enabled, the running server checks the time of its last successful cloud access in memory once a day. After more than 15 days without access, it sends a single MongoDB ping to keep the Atlas free cluster active. Failed pings are retried the next day.
- If the local database is empty on start, it is restored from the cloud. If the cloud can't be reached then, the app shows an error instead of starting empty.
- Copies only add or update. Deleted games move to an archive, where admins can restore them.
- Every edit keeps the version before it. Admins can see what changed, and restore any version, from the game's history.

Don't edit the cloud copy by hand. The next copy overwrites it.

## Game times

Game dates, times, filters and numbering use Sydney time. When importing a Poker Now link, the calculator uses a start timestamp if the ledger includes one. Otherwise, enter a time or choose **Import time from Poker Now log (.csv)** in the game details. The browser reads the start of hand #1 locally and treats timestamps without an offset as UTC. The log stays on your device.

Leaving the time blank uses the current Sydney clock time on the selected date. The database keeps the played instant in the existing `createdAt` field and records the first save separately in `recordedAt` for new games. Edits preserve that private timestamp.

## Beem GG expenses

Open **Admin > Manage GG members** and click **Refresh GG**. Search by handle, type or select website players, then click **Save all**. Clearing a name unlinks it. Changes stay pending across searches. The server validates the handle against live GG membership and keeps one mapping per player. Only Beem supplies handles and IDs. Mappings follow the Beem user ID across handle changes.

Games save independently of Beem. Existing games, including archived games, are marked sent on startup without contacting Beem. Only newly saved games start eligible. Open a game as an admin and check the settlement. The button beside History shows how many unresolved payouts it will request, for example **Request 2 payouts via Beem**. **Request via Beem** sends just one recipient's split. Use **Cancel request** or **Cancel remaining** to stop pending sends, including during the safety delay. A request already being sent finishes normally. Cancelled payouts remain unresolved and can be requested later. The server uses saved mappings and checks for local changes before posting. If Beem rejects a request, check the amounts and refresh GG. Messages identify the bot, game number, title, game date and Sydney request time.

Each request waits six seconds, including the first one. Payouts shows the countdown, any extra throttling, sending progress and receipt IDs. A confirmed split is marked **Sent** and automatically resolved. **Mark unresolved** asks for confirmation before clearing the active ID and making another request possible. The earlier expense stays in Beem. History records the recipient, amount and Sydney time of sends and local status changes without retaining the removed ID. Older receipts may lack timestamps.

The server locks the game before sending and records a receipt per confirmed expense. A known rejection allows retrying the remaining recipients. A lost response, interrupted batch or edited partial settlement stays locked for manual reconciliation in GG. Edits and history restores never reset receipts.

Only signed-in admins can open **History**. Beem history combines sends and local status changes with failures from the local `beemErrors` collection. A failed payout shows its trace ID, HTTP status or connection error, and Beem's reason when available. Expand **Response body** to inspect the failed expense response. Credential fields are redacted and the preview is limited to 8,192 characters. Outgoing request bodies and authentication responses are excluded. Older failures may have no saved response.

For the full diagnostic timeline, run `db.beemErrors.findOne({ _id: "<trace ID>" })` in the local `poker` MongoDB database. The trace includes timing, processing stages, retries, status codes and stack frames. If MongoDB cannot store the trace, the server logs it under the same ID.

For local development, set the six credential and network `BEEM_*` variables in the ignored `.env` and run `docker compose up -d --build beem-tunnel` alongside MongoDB. In Dokploy, set the same variables in the Compose environment and redeploy. Keep the profile and token out of Git.

- `BEEM_REFRESH_TOKEN` is the account's refresh grant. Replace it if revoked. The server reuses the access token until expiry or a 401 and shares concurrent refreshes.
- Copy the interface private key and peer public key into `BEEM_WG_PRIVATE_KEY` and `BEEM_WG_PUBLIC_KEY`.
- Use the interface IPv4 address without its prefix for `BEEM_WG_ADDRESS`, the tunnel's IPv4 DNS server for `BEEM_WG_DNS`, and the numeric peer IP and port for `BEEM_WG_ENDPOINT`.

MongoDB enforces a rolling limit across admins and workers. `BEEM_REQUEST_LIMIT` defaults to 10 calls per `BEEM_WINDOW_SECONDS` (60 seconds), including grants and retries. Expenses wait for a slot and start at least six seconds apart. Interactive lookups return 429 when the limit is reached.

The admin JSON routes `POST /api/beem/lookup` and `POST /api/beem/split` manage the GG directory and request a saved game's settlement respectively. The server calculates all amounts. Only the relay connects to Beem, using a userspace WireGuard network for DNS and TCP. Next.js verifies Beem's TLS certificate end to end. The relay has no published production port. The local override binds it to loopback on port 18443.

If the peer is unreachable, Beem requests fail while the rest of the app remains available. Network failures retry once except when an expense may already have been submitted. Unconfirmed expenses cannot be resent from the app.

## Checks

`npm run check` (lint and formatting), `npm run typecheck`, `npm test` and `npm run build` all run in CI. `npm run format` fixes formatting.
