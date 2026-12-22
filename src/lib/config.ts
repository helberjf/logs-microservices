import "dotenv/config";

export const config = {
  env: process.env.NODE_ENV ?? "development",
  port: Number(process.env.PORT ?? 3000),
  apiKey: process.env.API_KEY ?? "",
  databaseUrl: process.env.DATABASE_URL ?? "",
  redisUrl: process.env.REDIS_URL ?? "redis://localhost:6379",
  queueName: process.env.QUEUE_NAME ?? "logs-ingest",
};

export type Config = typeof config;

export function must<K extends keyof Config>(key: K): Config[K] {
  const v = config[key];
  if (typeof v === "string" && v.trim() === "") {
    throw new Error(`Missing configuration: ${key}`);
  }
  return v;
}
