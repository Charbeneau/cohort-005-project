import { eq } from "drizzle-orm";
import type { BetterSQLite3Database } from "drizzle-orm/better-sqlite3";
import * as schema from "~/db/schema";
import { UserRole, users } from "~/db/schema";
import { syncUser } from "~/lib/notification-preferences.server";
import type {
  NotificationPerson,
  Notifications,
} from "~/lib/notifications.server";

// ─── Users ───
// Signing up and editing a person's details. Each change the Notifications
// vendor shows (name, email, avatar) is synced to it, best effort. Role is
// never synced: recipients by role are worked out in Cadence at trigger time.
//
// Takes the database first and the Notifications port last, so tests can
// hand in an in-memory database and the fake adapter.

type Db = BetterSQLite3Database<typeof schema>;
type User = typeof users.$inferSelect;

function personOf(user: User): NotificationPerson {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    avatarUrl: user.avatarUrl,
  };
}

function findUser(db: Db, userId: number) {
  return db.select().from(users).where(eq(users.id, userId)).get();
}

/**
 * Creates a Student with this email, or finds the person who already has it
 * (signing up again logs them in). Only a new Student is synced.
 */
export async function signUp(
  db: Db,
  name: string,
  email: string,
  notifications: Notifications
): Promise<{ user: User; created: boolean }> {
  const existing = db.select().from(users).where(eq(users.email, email)).get();
  if (existing) return { user: existing, created: false };

  const user = db
    .insert(users)
    .values({ name, email, role: UserRole.Student, avatarUrl: null })
    .returning()
    .get();
  await syncUser(notifications, personOf(user));
  return { user, created: true };
}

/** A person editing their own name and bio; a name change is synced. */
export async function updateProfile(
  db: Db,
  userId: number,
  name: string,
  bio: string | null,
  notifications: Notifications
): Promise<User | undefined> {
  const before = findUser(db, userId);
  if (!before) return undefined;

  const user = db
    .update(users)
    .set({ name, bio: bio || null })
    .where(eq(users.id, userId))
    .returning()
    .get();
  if (user.name !== before.name) {
    await syncUser(notifications, personOf(user));
  }
  return user;
}

/** A Platform Admin editing someone's name and email; always synced. */
export async function updateUserDetails(
  db: Db,
  userId: number,
  name: string,
  email: string,
  notifications: Notifications
): Promise<User | undefined> {
  const user = db
    .update(users)
    .set({ name, email })
    .where(eq(users.id, userId))
    .returning()
    .get();
  if (user) await syncUser(notifications, personOf(user));
  return user;
}

/**
 * Syncs every user, one at a time, writing default preferences only where
 * they're missing, so running it again changes nothing people chose. Used by
 * the seed and the one-off backfill script.
 */
export async function syncAllUsers(
  db: Db,
  notifications: Notifications
): Promise<number> {
  const everyone = db.select().from(users).all();
  for (const user of everyone) {
    await syncUser(notifications, personOf(user));
  }
  return everyone.length;
}
