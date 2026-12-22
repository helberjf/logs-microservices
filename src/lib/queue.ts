import { Queue } from "bullmq";
import { redis } from "./redis.js";
import { config } from "./config.js";
import type { IngestPayload } from "../shared/schemas.js";

let ingestQueue: Queue<IngestPayload> | undefined;

export function getIngestQueue(): Queue<IngestPayload> {
  ingestQueue ??= new Queue<IngestPayload>(config.queueName, {
    connection: redis,
    defaultJobOptions: {
      attempts: 5,
      backoff: { type: "exponential", delay: 500 },
      removeOnComplete: { count: 1000 },
      removeOnFail: { count: 2000 },
    },
  });

  return ingestQueue;
}

export async function closeIngestQueue(): Promise<void> {
  if (!ingestQueue) return;
  await ingestQueue.close();
  ingestQueue = undefined;
}
