import express, {
  type NextFunction,
  type Request,
  type Response,
} from "express";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import cors from "cors";
import { logger } from "../lib/logger.js";
import { config } from "../lib/config.js";
import { pool } from "../lib/db.js";
import { closeIngestQueue, getIngestQueue } from "../lib/queue.js";
import { redis } from "../lib/redis.js";
import { observeApiRequest, renderPrometheusMetrics } from "../lib/metrics.js";
import { healthRouter } from "./routes/health.js";
import { logsRouter } from "./routes/logs.js";
import { statsRouter } from "./routes/stats.js";

export function buildServer(): express.Express {
  const app = express();

  app.use(helmet());
  app.use(cors({ origin: true }));
  app.use(rateLimit({ limit: 600, windowMs: 60 * 1000 }));
  app.use(express.json({ limit: "1mb" }));
  app.use(observeApiRequest);

  app.use((req, res, next) => {
    if (!config.apiKey) return next();
    if (req.header("x-api-key") !== config.apiKey) {
      return res.status(401).json({ error: "Unauthorized" });
    }
    return next();
  });

  app.use("/health", healthRouter);
  app.get("/metrics", async (_req, res) => {
    const queueCounts = await getIngestQueue()
      .getJobCounts("waiting", "active", "delayed", "completed", "failed")
      .catch(() => null);

    res
      .type("text/plain; version=0.0.4; charset=utf-8")
      .send(renderPrometheusMetrics({ queueCounts }));
  });
  app.use("/v1/logs", logsRouter);
  app.use("/v1/stats", statsRouter);

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    logger.error({ err }, "unhandled API error");
    if (res.headersSent) return;
    res.status(500).json({ error: "internal_error" });
  });

  return app;
}

export async function closeServerResources(): Promise<void> {
  await closeIngestQueue();
}

function main(): void {
  const app = buildServer();
  const server = app.listen(config.port, "0.0.0.0", () => {
    logger.info({ port: config.port }, "API started");
  });

  function shutdown(signal: NodeJS.Signals): void {
    logger.info({ signal }, "API shutting down...");
    server.close(async () => {
      await closeServerResources();
      await pool.end();
      await redis.quit().catch(() => redis.disconnect());
      process.exit(0);
    });
  }

  process.on("SIGINT", () => {
    shutdown("SIGINT");
  });

  process.on("SIGTERM", () => {
    shutdown("SIGTERM");
  });
}

if (process.env.VITEST !== "true") {
  try {
    main();
  } catch (err) {
    logger.error(err);
    process.exit(1);
  }
}
