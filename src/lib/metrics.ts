import type { NextFunction, Request, Response } from "express";

type Labels = Record<string, string | number>;
type Counter = { name: string; labels: Labels; value: number };
type MetricMetadata = { help: string; type: "counter" | "gauge" };

const counters = new Map<string, Counter>();
const metricMetadata: Record<string, MetricMetadata> = {
  logs_api_requests_total: {
    help: "API requests by method, route, and status.",
    type: "counter",
  },
  logs_ingest_accepted_total: {
    help: "Logs accepted for asynchronous ingestion.",
    type: "counter",
  },
  logs_ingest_failed_total: {
    help: "Ingest requests that failed before enqueueing.",
    type: "counter",
  },
};

function labelKey(labels: Labels): string {
  return Object.entries(labels)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, value]) => `${key}=${String(value)}`)
    .join(",");
}

function metricKey(name: string, labels: Labels): string {
  return `${name}{${labelKey(labels)}}`;
}

function escapeLabelValue(value: string | number): string {
  return String(value).replaceAll("\\", "\\\\").replaceAll('"', '\\"');
}

function formatLabels(labels: Labels): string {
  const entries = Object.entries(labels);
  if (entries.length === 0) return "";
  return `{${entries
    .map(([key, value]) => `${key}="${escapeLabelValue(value)}"`)
    .join(",")}}`;
}

export function incrementCounter(
  name: string,
  labels: Labels = {},
  amount = 1,
): void {
  const key = metricKey(name, labels);
  const existing = counters.get(key);
  counters.set(key, {
    name,
    labels,
    value: (existing?.value ?? 0) + amount,
  });
}

export function observeApiRequest(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  res.on("finish", () => {
    incrementCounter("logs_api_requests_total", {
      method: req.method,
      route: req.originalUrl.split("?")[0] ?? req.originalUrl,
      status: res.statusCode,
    });
  });
  next();
}

export function incrementIngestAccepted(count = 1): void {
  incrementCounter("logs_ingest_accepted_total", {}, count);
}

export function incrementIngestFailed(count = 1): void {
  incrementCounter("logs_ingest_failed_total", {}, count);
}

function renderCounter(metric: Counter): string {
  return `${metric.name}${formatLabels(metric.labels)} ${metric.value}`;
}

export function renderPrometheusMetrics({
  queueCounts = null,
}: { queueCounts?: Record<string, number> | null } = {}): string {
  const lines = [
    "# HELP logs_process_uptime_seconds Process uptime in seconds.",
    "# TYPE logs_process_uptime_seconds gauge",
    `logs_process_uptime_seconds ${process.uptime().toFixed(3)}`,
  ];
  const renderedMetadata = new Set(["logs_process_uptime_seconds"]);

  for (const metric of counters.values()) {
    if (!renderedMetadata.has(metric.name)) {
      const metadata = metricMetadata[metric.name];
      if (metadata) {
        lines.push(`# HELP ${metric.name} ${metadata.help}`);
        lines.push(`# TYPE ${metric.name} ${metadata.type}`);
      }
      renderedMetadata.add(metric.name);
    }
    lines.push(renderCounter(metric));
  }

  if (queueCounts) {
    lines.push(
      "# HELP logs_queue_jobs BullMQ ingest queue jobs by state.",
      "# TYPE logs_queue_jobs gauge",
    );
    for (const [state, count] of Object.entries(queueCounts)) {
      lines.push(`logs_queue_jobs${formatLabels({ state })} ${count}`);
    }
  }

  return `${lines.join("\n")}\n`;
}

export function resetMetricsForTests(): void {
  counters.clear();
}
