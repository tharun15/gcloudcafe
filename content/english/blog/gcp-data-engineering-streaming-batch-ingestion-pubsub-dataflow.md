---
title: "Data Engineering on GCP (Part 3): Choosing a Reliable Real-Time Ingestion Path"
meta_title: "GCP Ingestion Architecture: Pub/Sub, Dataflow & Write API"
description: "An architectural decision guide for GCP data ingestion: choosing between Pub/Sub BigQuery subscriptions, Cloud Dataflow, the BigQuery Storage Write API, and GCS batch loads."
date: 2026-10-04
image: "/images/gcp-data-engineering-streaming-batch-ingestion.jpg"
categories: ["Google Cloud", "Architecture"]
tags: ["Data Engineering", "GCP", "PubSub", "Dataflow", "BigQuery", "Streaming", "Architecture"]
author: tharun-vempati
featured: true
draft: false
series: "Data Engineering on Google Cloud"
series_order: 3
series_description: "A practical architecture and hands-on guide to Google Cloud data engineering: Cloud Storage landing, BigLake external connections, partitioned and clustered BigQuery tables, dual-timestamp watermarks, materialized views, Time Travel recovery, authorized views, and streaming ingestion pipelines."
series_image: "/images/series-images/gcp-data-engineering-series-poster.jpg"
faqs:
  - question: "When should you use BigQuery Storage Write API over Pub/Sub BigQuery subscriptions?"
    answer: "Pub/Sub BigQuery subscriptions offer zero-code, serverless ingestion for landing raw event streams. The BigQuery Storage Write API is best when custom applications need persistent gRPC streaming with fine-grained batching or committed exactly-once stream semantics."
  - question: "When is Cloud Dataflow strictly required in a GCP ingestion pipeline?"
    answer: "Cloud Dataflow (Apache Beam) is necessary when ingestion requires stateful event-time windowing, sessionization, multi-stream joins, PII redaction or external enrichment, or structured Dead-Letter Queue routing."
  - question: "How do you handle duplicate events in Pub/Sub streaming pipelines?"
    answer: "Pub/Sub provides at-least-once delivery by default. Assign a stable business event_id at the producer, land raw events append-only in Bronze, and deduplicate downstream using deterministic window functions or MERGE logic."
---

In [Part 1](/blog/gcp-data-engineering-storage-building-blocks/) and [Part 2](/blog/gcp-data-engineering-hands-on-storage-pipeline-lab/), we designed and deployed the Cloud Storage and BigQuery foundation.

The next architectural boundary determines whether analytical latency spikes ever take down customer-facing applications: **how events move from live services into BigQuery**.

The foundational rule is simple: **a transactional producer's only job is to publish an immutable event fast and move on.** Never wire checkout or core API threads to write synchronously to a data warehouse. Decouple production traffic through a durable event buffer, then select the **smallest ingestion path** that satisfies your latency and transformation requirements.

---

## 1. Picking the Smallest Correct Ingestion Path

Google Cloud offers four overlapping ingestion mechanisms. Most teams over-engineer by spinning up Apache Beam / Dataflow clusters when a serverless subscription or batch load job would run at a fraction of the cost and operational complexity.

```mermaid
flowchart LR
    API["Application Producer"] --> PS["Cloud Pub/Sub<br/>Decoupling Buffer"]
    PS -->|"Zero-Code Raw Landing"| BQSub["Pub/Sub BQ Subscription<br/>Bronze Raw Table"]
    PS -->|"Stateful / PII / Windowing"| DF["Cloud Dataflow (Beam)<br/>Silver Facts + DLQ"]
    Batch["Partner Batch Files"] --> GCS["Cloud Storage"] --> Load["BigQuery Load Job<br/>Free Bulk Ingestion"]
```

| Business Requirement | Recommended Path | Why It Fits |
| :--- | :--- | :--- |
| **Land raw streaming events with zero pipeline ops** | **Pub/Sub BigQuery Subscription** | Serverless export using Storage Write API under the hood; ideal for append-only Bronze landing. |
| **PII redaction, enrichment, event-time windows, or DLQ routing** | **Cloud Dataflow (Apache Beam)** | Provides managed stateful stream processing, watermarks, side outputs, and horizontal autoscaling. |
| **Custom microservice streaming directly at high throughput** | **BigQuery Storage Write API** | Low-latency gRPC streaming with Default (at-least-once) or Committed (exactly-once offset) streams. |
| **Hourly/daily bulk files, partner drops, or historical backfills** | **GCS + BigQuery Load Jobs** | Free shared-slot batch loading; simple, atomic, and resilient when sub-minute freshness isn't needed. |

**Architect's rule:** Use a **Pub/Sub BigQuery Subscription** by default to capture an immutable Bronze audit trail. Add a **Dataflow** consumer only when records genuinely require in-flight transformation, masking, or event-time windowing.

---

## 2. Delivery Guarantees Are Not Business Idempotency

Confusing transport delivery semantics with business deduplication is the #1 source of inflated revenue dashboards:

- **Pub/Sub is at-least-once by default.** Network retries and worker restarts *will* deliver duplicate messages.
- **Exactly-once transport does not stop application duplicates.** If a mobile client times out and resubmits an order with a brand-new payload ID, the transport layer sees two completely distinct valid events.

**The production contract:** Every published event must carry a deterministic business identifier (`event_id`), a domain entity key (`order_id`), integer minor currency units (`amount_cents`—never floating point), and both `event_timestamp` and `published_at`.

{{< arch-code title="Canonical Event Contract & Bronze Deduplication View" file="event-contract-and-dedup.sql" lang="sql" summary="Defines the required producer JSON fields and a deterministic BigQuery deduplication pattern over an append-only Bronze table." >}}
/*
Canonical Producer JSON Contract:
{
  "event_id": "01J9X7M8K2...",
  "event_type": "order.confirmed",
  "event_version": 1,
  "order_id": "ORD-9042",
  "region": "EU",
  "amount_cents": 64500,
  "event_timestamp": "2026-10-04T14:02:15Z",
  "published_at": "2026-10-04T14:02:16Z"
}
*/

CREATE OR REPLACE VIEW `analytics_silver.v_orders_deduplicated` AS
SELECT
  event_id,
  order_id,
  region,
  amount_cents,
  event_timestamp,
  published_at
FROM `analytics_bronze.order_events_raw`
WHERE DATE(event_timestamp) >= DATE_SUB(CURRENT_DATE(), INTERVAL 7 DAY)
QUALIFY ROW_NUMBER() OVER (
  PARTITION BY event_id
  ORDER BY published_at DESC
) = 1;
{{< /arch-code >}}

---

## 3. Ordering Keys and Event-Time Watermarks

Two distributed-systems trade-offs must be decided explicitly before writing streaming code:

1. **Use Pub/Sub Ordering Keys sparingly.** Pub/Sub does not offer global FIFO ordering—ordering applies only per `ordering_key` within a single region. More importantly, **one unprocessable poison-pill message stalls every subsequent message sharing that key** (head-of-line blocking). Even with ordering keys enabled, persist a monotonic `event_version` inside the payload so downstream tables reject stale updates safely.
2. **Aggregate by Event Time, not Processing Time.** Mobile disconnects and service restarts delay message arrival. Grouping hourly metrics by `published_at` measures network lag rather than business activity. Use **event-time windows** with explicit `allowedLateness` in Dataflow (or lookback windows in SQL transformations) so late-arriving records land in the correct business bucket.

---

## Next in This Series

In **[Part 4](/blog/gcp-data-engineering-streaming-pipeline-lab/)**, we build this dual-consumer ingestion architecture hands-on: wiring a Pub/Sub topic to both a serverless Bronze BigQuery subscription and an Apache Beam Dataflow pipeline with structured quarantine routing.
