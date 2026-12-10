---
title: "Data Engineering on GCP (Part 4): Building a Production-Ready Real-Time Streaming Pipeline"
meta_title: "GCP Streaming Pipeline Lab: Pub/Sub, Dataflow, and BigQuery"
description: "An architectural implementation of a dual-consumer GCP streaming pipeline: Pub/Sub BigQuery subscriptions for raw Bronze landing, Apache Beam on Dataflow for validation and event-time windowing, and quarantine DLQ isolation."
date: 2026-10-07
image: "/images/gcp-streaming-pipeline-lab.jpg"
categories: ["Google Cloud", "Architecture"]
tags: ["Data Engineering", "GCP", "PubSub", "Dataflow", "BigQuery", "Apache Beam", "Hands-On Lab"]
author: tharun-vempati
featured: true
draft: false
series: "Data Engineering on Google Cloud"
series_order: 4
series_description: "A practical architecture and hands-on guide to Google Cloud data engineering: Cloud Storage landing, BigLake external connections, partitioned and clustered BigQuery tables, dual-timestamp watermarks, materialized views, Time Travel recovery, authorized views, and streaming ingestion pipelines."
series_image: "/images/series-images/gcp-data-engineering-series-poster.jpg"
faqs:
  - question: "How does a Dead-Letter Queue (DLQ) work in streaming data ingestion?"
    answer: "When an incoming message fails schema validation or JSON parsing, instead of crashing workers or dropping data, the pipeline tags it with error metadata and routes it to a separate quarantine table or DLQ topic for audit and replay."
  - question: "What is the difference between Event Time and Processing Time in streaming data?"
    answer: "Event Time is the timestamp when the event actually occurred on the client or source system. Processing Time is the timestamp when the streaming worker observes and processes the message."
  - question: "How do you handle late-arriving streaming events in Apache Beam and Dataflow?"
    answer: "Assign event timestamps via TimestampedValue, apply FixedWindows with allowed_lateness and accumulation triggers, and let late records emit refined updates rather than silently dropping them."
---

In [Part 3](/blog/gcp-data-engineering-streaming-batch-ingestion-pubsub-dataflow/), we established when to use a serverless Pub/Sub BigQuery subscription versus Cloud Dataflow.

In production, you rarely pick just one. The most resilient pattern is a **dual-consumer architecture** attached to the same Pub/Sub topic: one zero-ops subscription captures an untouched Bronze audit log, while a Dataflow pipeline validates, masks, windows, and routes clean facts into Silver and malformed payloads into Quarantine.

```mermaid
flowchart TD
    Topic["Cloud Pub/Sub Topic<br/>order-events-live"]
    SubBronze["Pub/Sub BQ Subscription<br/>(Zero-Code Audit Path)"]
    SubBeam["Pub/Sub Pull Subscription<br/>(Dataflow Consumer)"]
    Bronze["BigQuery Bronze<br/>raw_order_events"]
    Beam["Cloud Dataflow (Apache Beam)<br/>Validate · Mask · Window"]
    Silver["BigQuery Silver<br/>fact_orders_stream"]
    DLQ["BigQuery Quarantine<br/>poisoned_events"]

    Topic --> SubBronze --> Bronze
    Topic --> SubBeam --> Beam
    Beam -->|"Valid Records"| Silver
    Beam -->|"Parse / Schema Errors"| DLQ
```

---

## 1. Why the Dual-Consumer Pattern Prevents Data Loss

If you route traffic *only* through Dataflow and deploy a buggy transformation that misparses a new field, you risk losing raw source fidelity while debugging.

By attaching a **Pub/Sub BigQuery Subscription** to the same topic:
- Every raw JSON envelope lands untouched in `analytics_bronze.raw_order_events` with `write_metadata` enabled (preserving `message_id`, `publish_time`, and attributes).
- You can fix a Dataflow bug and replay any affected time window straight from Bronze without asking upstream application teams to re-emit events.

{{< arch-code title="Provision Pub/Sub Topic, Bronze BQ Subscription & Tables" file="01-setup-pubsub-bronze.sh" lang="bash" summary="Creates the Pub/Sub topic, Bronze/Silver/Quarantine BigQuery tables, and wires the serverless Pub/Sub BigQuery subscription." >}}
#!/usr/bin/env bash
set -euo pipefail

export PROJECT_ID="${PROJECT_ID:?Set PROJECT_ID}"
export TOPIC="order-events-live"

# 1. Create Pub/Sub topic and Dataflow pull subscription
gcloud pubsub topics create "${TOPIC}" --project="${PROJECT_ID}"
gcloud pubsub subscriptions create "${TOPIC}-dataflow-sub" \
  --topic="${TOPIC}" \
  --ack-deadline=60 \
  --project="${PROJECT_ID}"

# 2. Create Bronze raw table compatible with Pub/Sub metadata export
bq query --use_legacy_sql=false "
CREATE TABLE IF NOT EXISTS \`${PROJECT_ID}.analytics_bronze.raw_order_events\` (
  data            STRING,
  subscription_name STRING,
  message_id      STRING,
  publish_time    TIMESTAMP,
  attributes      STRING
)
PARTITION BY DATE(publish_time);
"

# 3. Attach serverless Pub/Sub -> BigQuery subscription (zero compute ops)
gcloud pubsub subscriptions create "${TOPIC}-bq-bronze-sub" \
  --topic="${TOPIC}" \
  --bigquery-table="${PROJECT_ID}:analytics_bronze.raw_order_events" \
  --write-metadata \
  --project="${PROJECT_ID}"
{{< /arch-code >}}

---

## 2. Quarantine Isolation (Dead-Letter Branching) in Apache Beam

Never let an uncaught `JSONDecodeError` or missing field crash a streaming worker in an infinite retry loop. A single malformed message can stall throughput and burn Dataflow vCPU quota for hours.

**Architectural pattern:** Use Apache Beam **Tagged Outputs (`pvalue.TaggedOutput`)** inside a defensive `DoFn`:
- **Main output (`valid`)**: Parsed, schema-checked records with PII stripped and `event_timestamp` attached for event-time windowing.
- **Side output (`quarantine`)**: The exact raw payload, failure reason, and error timestamp routed to `analytics_quarantine.poisoned_events` so engineers can inspect and replay failures without blocking live traffic.

---

## 3. Selecting the Right BigQuery Sink Mode

When writing from Dataflow to BigQuery, avoid the legacy `STREAMING_INSERTS` API—it costs more and lacks modern throughput scaling. Use the **Storage Write API**:

| Sink Method | Consistency | Throughput & Cost | Best Fit |
| :--- | :--- | :--- | :--- |
| **`STORAGE_WRITE_API`** | Exactly-once via Beam checkpoints | Higher throughput, lower cost than legacy inserts | Financial facts and stateful windowed aggregates |
| **`STORAGE_API_AT_LEAST_ONCE`** | At-least-once | Lowest latency & lowest Dataflow worker CPU overhead | High-volume streams already deduplicated in Silver/Dataform |

{{< arch-code title="Apache Beam Streaming Pipeline with Quarantine Routing" file="streaming_pipeline.py" lang="python" summary="Reads from Pub/Sub, validates contracts, isolates malformed payloads to Quarantine via TaggedOutput, and writes clean records via BigQuery Storage Write API." >}}
import json
from datetime import datetime, timezone
import apache_beam as beam
from apache_beam import pvalue
from apache_beam.options.pipeline_options import PipelineOptions, StandardOptions

REQUIRED_FIELDS = ("event_id", "order_id", "region", "amount_cents", "event_timestamp")


class ValidateAndRoute(beam.DoFn):
    def process(self, raw_bytes):
        now_iso = datetime.now(timezone.utc).isoformat()
        try:
            payload = json.loads(raw_bytes.decode("utf-8"))
            missing = [f for f in REQUIRED_FIELDS if f not in payload]
            if missing or not isinstance(payload["amount_cents"], int) or payload["amount_cents"] < 0:
                raise ValueError(f"Contract violation; missing={missing}")

            # Strip sensitive fields and emit clean Silver fact
            clean = {
                "event_id": payload["event_id"],
                "order_id": payload["order_id"],
                "region": payload["region"],
                "order_status": payload.get("order_status", "CONFIRMED"),
                "amount_cents": payload["amount_cents"],
                "event_timestamp": payload["event_timestamp"],
                "ingested_at": now_iso,
            }
            yield clean
        except Exception as err:
            yield pvalue.TaggedOutput(
                "quarantine",
                {
                    "raw_payload": raw_bytes.decode("utf-8", errors="replace"),
                    "error_message": str(err),
                    "failed_at": now_iso,
                },
            )


def run(project_id: str, subscription: str, silver_table: str, quarantine_table: str, argv=None):
    options = PipelineOptions(argv)
    options.view_as(StandardOptions).streaming = True

    with beam.Pipeline(options=options) as p:
        routed = (
            p
            | "ReadPubSub" >> beam.io.ReadFromPubSub(subscription=subscription)
            | "ValidateAndRoute" >> beam.ParDo(ValidateAndRoute()).with_outputs("quarantine", main="valid")
        )

        (
            routed.valid
            | "WriteSilver"
            >> beam.io.WriteToBigQuery(
                silver_table,
                method=beam.io.WriteToBigQuery.Method.STORAGE_WRITE_API,
                write_disposition=beam.io.BigQueryDisposition.WRITE_APPEND,
                create_disposition=beam.io.BigQueryDisposition.CREATE_NEVER,
            )
        )

        (
            routed.quarantine
            | "WriteQuarantine"
            >> beam.io.WriteToBigQuery(
                quarantine_table,
                method=beam.io.WriteToBigQuery.Method.STORAGE_API_AT_LEAST_ONCE,
                write_disposition=beam.io.BigQueryDisposition.WRITE_APPEND,
                create_disposition=beam.io.BigQueryDisposition.CREATE_IF_NEEDED,
            )
        )
{{< /arch-code >}}

{{< arch-code title="Deploy Streaming Job on Dataflow Runner v2" file="02-deploy-dataflow-job.sh" lang="bash" summary="Launches the Apache Beam pipeline on Google Cloud Dataflow with autoscaling bounds and Streaming Engine enabled." >}}
#!/usr/bin/env bash
set -euo pipefail

export PROJECT_ID="${PROJECT_ID:?Set PROJECT_ID}"
export REGION="us-central1"
export TEMP_BUCKET="${PROJECT_ID}-dataflow-temp"

python3 streaming_pipeline.py \
  --runner=DataflowRunner \
  --project="${PROJECT_ID}" \
  --region="${REGION}" \
  --temp_location="gs://${TEMP_BUCKET}/temp" \
  --staging_location="gs://${TEMP_BUCKET}/staging" \
  --enable_streaming_engine \
  --experiments=use_runner_v2 \
  --max_num_workers=6 \
  --autoscaling_algorithm=THROUGHPUT_BASED
{{< /arch-code >}}

---

## 4. Operational Metrics to Alert On

Once live on Dataflow, monitor three signals rather than just job status:
1. **System Lag & Data Watermark Lag:** Rising lag signals worker saturation or an external sink bottleneck before dashboards go stale.
2. **Quarantine Row Spike:** A sudden jump in `analytics_quarantine.poisoned_events` immediately flags an unannounced upstream schema change.
3. **Oldest Unacked Message Age (Pub/Sub):** Independent health signal that fires even if Dataflow itself stops reporting metrics.

---

## Next in This Series

Events are now streaming safely into BigQuery—but raw streams still contain retries, late updates, and business-rule anomalies. In **[Part 5](/blog/gcp-data-engineering-transformations-dataform-dbt/)**, we architect the **Medallion Transformation Layer (Bronze → Silver → Gold)** using Dataform and dbt.
