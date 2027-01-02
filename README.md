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

## Beem GG expenses

Sign in and open **Admin → Split a Beem expense**. Look up the person who paid first, then each payer. Enter whole cents or use Random split. Review the shares before creating the expense. Anyone with admin access can submit expenses on the configured Beem account.

For local development, set the six `BEEM_*` variables in the ignored `.env` and run `docker compose up -d --build beem-tunnel` alongside MongoDB. In Dokploy, set the same variables in the Compose environment and redeploy. Keep the profile and token out of Git.

- `BEEM_REFRESH_TOKEN` is the account's refresh grant. Replace it if revoked. Refreshed credentials are held in memory.
- Copy the interface private key and peer public key into `BEEM_WG_PRIVATE_KEY` and `BEEM_WG_PUBLIC_KEY`.
- Use the interface IPv4 address without its prefix for `BEEM_WG_ADDRESS`, the tunnel's IPv4 DNS server for `BEEM_WG_DNS`, and the numeric peer IP and port for `BEEM_WG_ENDPOINT`.

The admin JSON routes `POST /api/beem/lookup` and `POST /api/beem/split` accept a handle object and an expense respectively. Each checks live GG membership. Only the relay connects to Beem, using a userspace WireGuard network for DNS and TCP. Next.js verifies Beem's TLS certificate end to end. The relay has no published production port. The local override binds it to loopback on port 18443.

If the peer is unreachable, Beem requests fail while the rest of the app remains available. Network failures retry once except when an expense may already have been submitted. Check the GG expense list in Beem before resubmitting an unconfirmed expense.

## Checks

`npm run check` (lint and formatting), `npm run typecheck`, `npm test` and `npm run build` all run in CI. `npm run format` fixes formatting.
