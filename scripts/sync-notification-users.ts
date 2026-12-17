// One-off backfill: syncs every existing user to Notifications (Knock) with
// their name, email and avatar, and writes default preferences only where a
// user has none, so it is safe to run more than once.
//
//   npm run notifications:sync-users
//
// Reads KNOCK_SECRET_API_KEY from .env; without it the no-op adapter only logs.
import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import * as schema from "../app/db/schema";
import { defaultNotifications } from "../app/lib/notifications.server";
import { loadKnockEnv } from "../app/lib/knock-env.server";
import { syncAllUsers } from "../app/lib/users.server";

async function main() {
  const db = drizzle(new Database("data.db", { fileMustExist: true }), {
    schema,
  });
  const target = loadKnockEnv().secretApiKey ? "Knock" : "the no-op adapter";
  console.log(`Syncing users to ${target}…`);
  const synced = await syncAllUsers(db, defaultNotifications());
  console.log(`✓ Synced ${synced} users (failures, if any, are logged above)`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
