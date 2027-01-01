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
- If the local database is empty on start, it is restored from the cloud. If the cloud can't be reached then, the app shows an error instead of starting empty.
- Copies only add or update. Deleted games move to an archive, where admins can restore them.
- Every edit keeps the version before it. Admins can see what changed, and restore any version, from the game's history.

Don't edit the cloud copy by hand. The next copy overwrites it.

## Checks

`npm run check` (lint and formatting), `npm run typecheck`, `npm test` and `npm run build` all run in CI. `npm run format` fixes formatting.

## Optional Discord settlement messages

Set these server variables in Dokploy or your local environment and restart the app.

- `DISCORD_TOKEN` is a Discord bot token. Keep it private.
- `DISCORD_GROUP_ID` is the poker group ID from `/groups/<id>`, not the Discord server ID.
- `DISCORD_PLAYERS` is a single line of JSON keyed by saved player name, for example
  `{"Alice":{"discord":"123456789012345678"},"Bob":{"beem":"bob"},"Cam":{"payid":true}}`.

Verify IDs with consenting players. Use bare Beem handles, never bank details.
Update the mapping when renaming players. Use only your own Discord ID on a
test database for the first test. The bot and recipient should share a server
with DMs enabled.

Review the payouts and check the Discord option when saving a new game as
admin. Edits and restores never send messages. Each linked winner gets their
own breakdown. Unmapped payers are manual. PayID winners use PayID for all
payers. Beem links include only Beem amounts. Correct the equal shares and
check the amounts before submitting a split.

The receipt reports delivery after the game is saved. Check unconfirmed
messages directly and do not save again to retry. Delivery does not confirm payment.
