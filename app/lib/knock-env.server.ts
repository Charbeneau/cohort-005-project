import { existsSync } from "node:fs";

// ─── Knock settings ───
// React Router dev runs on Vite, which only puts VITE_ values from .env on
// process.env, and tsx scripts don't load .env at all. So the Knock values
// are loaded from .env on purpose, the first time they're asked for (never at
// import, so this module stays side-effect free). A missing .env is fine: the
// app then runs without Knock.

export type KnockEnv = {
  secretApiKey: string | undefined;
  publicApiKey: string | undefined;
  signingKey: string | undefined;
  feedChannelId: string | undefined;
};

let loaded = false;

export function loadKnockEnv(): KnockEnv {
  if (!loaded) {
    loaded = true;
    if (!process.env.KNOCK_SECRET_API_KEY && existsSync(".env")) {
      process.loadEnvFile(".env");
    }
  }
  return {
    secretApiKey: process.env.KNOCK_SECRET_API_KEY || undefined,
    publicApiKey: process.env.KNOCK_PUBLIC_API_KEY || undefined,
    signingKey: process.env.KNOCK_SIGNING_KEY || undefined,
    feedChannelId: process.env.KNOCK_FEED_CHANNEL_ID || undefined,
  };
}
