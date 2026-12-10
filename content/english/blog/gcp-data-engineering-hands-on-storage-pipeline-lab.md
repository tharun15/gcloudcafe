---
title: "Data Engineering on GCP: Building the Production Storage & Access Layer (Hands-On Lab)"
meta_title: "GCP Data Engineering Lab: Cloud Storage to BigQuery"
description: "An end-to-end architectural implementation of a GCP storage and access layer: dual-region Cloud Storage, BigLake delegation, partitioned BigQuery MERGE, Time Travel recovery, and Authorized Views."
date: 2026-09-30
image: "/images/gcp-storage-pipeline-lab.jpg"
categories: ["Google Cloud", "Architecture"]
tags: ["Data Engineering", "GCP", "BigQuery", "Cloud Storage", "SQL", "Hands-On Lab"]
author: tharun-vempati
featured: true
draft: false
series: "Data Engineering on Google Cloud"
series_order: 2
series_description: "A practical architecture and hands-on guide to Google Cloud data engineering: Cloud Storage landing, BigLake external connections, partitioned and clustered BigQuery tables, dual-timestamp watermarks, materialized views, Time Travel recovery, and authorized views."
series_image: "/images/series-images/gcp-data-engineering-series-poster.jpg"
faqs:
  - question: "How do you load CSV or JSON data from Cloud Storage into BigQuery using the CLI?"
    answer: "Run bq load --source_format=NEWLINE_DELIMITED_JSON --autodetect mydataset.mytable gs://mybucket/data/*.json. BigQuery provisions background compute to ingest and columnarize the files into Capacitor format."
  - question: "How do you enable automatic cost controls with BigQuery partitioning?"
    answer: "Set require_partition_filter=true in table options. Any query executed against the table without a WHERE clause filtering on the partition column is automatically rejected, preventing accidental expensive full-table scans."
  - question: "What is the advantage of BigQuery Materialized Views over regular views?"
    answer: "Materialized Views precompute and persist aggregated query results. BigQuery's smart query engine automatically rewrites incoming queries to read from the precomputed materialized view whenever faster, without changing downstream queries."
---

In [Part 1](/blog/gcp-data-engineering-storage-building-blocks/), we defined the architectural separation between raw Cloud Storage landing, BigLake discovery, partitioned/clustered BigQuery tables, and governed views.

This implementation guide walks through the **exact deployment sequence and IAM boundaries** required to stand up that layer cleanly in Google Cloud—and verify failure recovery before production traffic hits it.

```mermaid
flowchart TD
    S1["1. Dual-Region GCS Bucket + Parquet Landing"]
    S2["2. BigLake Cloud Resource Connection (IAM Delegation)"]
    S3["3. Partitioned + Clustered BigQuery Fact Table"]
    S4["4. Partition-Scoped Idempotent MERGE"]
    S5["5. Time Travel Rollback + Authorized View Sharing"]

    S1 --> S2 --> S3 --> S4 --> S5
```

---

## 1. Provisioning Storage and BigLake IAM Delegation

A common anti-pattern in early GCP setups is granting data analysts `roles/storage.objectViewer` directly on the raw landing bucket so they can query External Tables. That bypasses warehouse governance completely.

Instead, create a **BigLake Cloud Resource Connection**. BigQuery provisions a dedicated Google-managed service account for that connection:
- Grant `roles/storage.objectViewer` **only to the BigLake connection service account**.
- Grant analysts BigQuery table/column permissions—never raw bucket access.

{{< arch-code title="Provision Dual-Region GCS Bucket, Datasets & BigLake Connection" file="01-provision-gcs-biglake.sh" lang="bash" summary="Creates the landing bucket, core/sharing BigQuery datasets, BigLake connection, and binds least-privilege IAM to the connection service account." >}}
#!/usr/bin/env bash
set -euo pipefail

export PROJECT_ID="${PROJECT_ID:?Set PROJECT_ID}"
export LOCATION="US"
export BUCKET_NAME="${PROJECT_ID}-data-lake-raw"

# 1. Create uniform-access GCS bucket for raw immutable Parquet landing
gcloud storage buckets create "gs://${BUCKET_NAME}" \
  --project="${PROJECT_ID}" \
  --location="${LOCATION}" \
  --uniform-bucket-level-access

# 2. Create isolated core and partner-sharing BigQuery datasets
bq --location="${LOCATION}" mk --dataset "${PROJECT_ID}:analytics_core"
bq --location="${LOCATION}" mk --dataset "${PROJECT_ID}:analytics_sharing"

# 3. Create BigLake Cloud Resource connection
bq mk --connection \
  --location="${LOCATION}" \
  --project_id="${PROJECT_ID}" \
  --connection_type=CLOUD_RESOURCE \
  biglake-gcs-conn

# 4. Grant GCS read permission exclusively to the BigLake service account
CONN_SA=$(bq show --format=prettyjson --connection "${PROJECT_ID}.${LOCATION}.biglake-gcs-conn" \
  | python3 -c "import sys, json; print(json.load(sys.stdin)['cloudResource']['serviceAccountId'])")

gcloud storage buckets add-iam-policy-binding "gs://${BUCKET_NAME}" \
  --member="serviceAccount:${CONN_SA}" \
  --role="roles/storage.objectViewer"
{{< /arch-code >}}

---

## 2. Loading Managed Tables with Partition-Scoped Idempotent `MERGE`

When late-arriving updates or retried batch files land in staging, running an unscoped `MERGE` across a multi-terabyte table forces BigQuery to scan every historical partition.

**Architectural pattern:** Always extract the affected `event_date` partition list from the incoming batch first, and constrain the `MERGE` target predicate (`T.event_date IN UNNEST(affected_dates)`) so BigQuery prunes untouched partitions before matching keys.

{{< arch-code title="BigLake External Table + Partition-Scoped Idempotent MERGE" file="02-create-tables-and-merge.sql" lang="sql" summary="Maps raw Parquet files via BigLake, defines the managed partitioned fact table, and merges late-arriving rows without full-table scans." >}}
-- 1. Map raw GCS Parquet files through BigLake (zero direct GCS IAM for users)
CREATE OR REPLACE EXTERNAL TABLE `analytics_core.ext_orders_raw`
WITH CONNECTION `US.biglake-gcs-conn`
OPTIONS (
  format = 'PARQUET',
  uris = ['gs://YOUR_BUCKET/raw/orders/*.parquet']
);

-- 2. Target managed table with strict partition filter enforcement
CREATE TABLE IF NOT EXISTS `analytics_core.fact_orders` (
  event_id        STRING    NOT NULL,
  order_id        STRING    NOT NULL,
  region          STRING    NOT NULL,
  order_status    STRING    NOT NULL,
  amount_cents    INT64     NOT NULL,
  event_date      DATE      NOT NULL,
  event_timestamp TIMESTAMP NOT NULL,
  ingested_at     TIMESTAMP NOT NULL
)
PARTITION BY event_date
CLUSTER BY region, order_status
OPTIONS (require_partition_filter = true);

-- 3. Partition-scoped idempotent MERGE (prunes all untouched historical dates)
DECLARE affected_dates ARRAY<DATE> DEFAULT (
  SELECT ARRAY_AGG(DISTINCT DATE(event_timestamp))
  FROM `analytics_core.ext_orders_raw`
);

MERGE `analytics_core.fact_orders` AS T
USING (
  SELECT
    event_id,
    order_id,
    region,
    order_status,
    amount_cents,
    DATE(event_timestamp) AS event_date,
    event_timestamp,
    CURRENT_TIMESTAMP() AS ingested_at
  FROM `analytics_core.ext_orders_raw`
  QUALIFY ROW_NUMBER() OVER (PARTITION BY event_id ORDER BY event_timestamp DESC) = 1
) AS S
ON T.event_date IN UNNEST(affected_dates)
  AND T.event_id = S.event_id
WHEN MATCHED THEN
  UPDATE SET
    order_status = S.order_status,
    amount_cents = S.amount_cents,
    ingested_at  = S.ingested_at
WHEN NOT MATCHED THEN
  INSERT ROW;
{{< /arch-code >}}

---

## 3. Verifying Disaster Recovery and Zero-PII Access Boundaries

Before declaring a storage layer production-ready, validate two operational guarantees:

1. **Point-in-Time Recovery (Time Travel + Snapshots):** Simulate a destructive DML bug (`UPDATE` missing a `WHERE` clause) and restore the table state using `FOR SYSTEM_TIME AS OF` into a verification table before swapping. For retention beyond BigQuery's 7-day Time Travel limit, schedule immutable **Table Snapshots** (billed only for changed delta bytes).
2. **Authorized View Delegation:** Placing a view in `analytics_sharing` is not enough—BigQuery still checks source-table IAM unless you explicitly register the view as an **Authorized View** in the `analytics_core` dataset access list.

| Verification Check | Expected Result | What Failure Indicates |
| :--- | :--- | :--- |
| Query `fact_orders` without `WHERE event_date ...` | Rejected at compile time | `require_partition_filter = true` is missing |
| Query `v_partner_region_summary` as external viewer | Returns aggregated rows | Missing view authorization on `analytics_core` or missing `bigquery.jobUser` |
| Query `fact_orders` directly as external viewer | `403 Access Denied` | Over-broad dataset IAM leaked raw PII access |

{{< arch-code title="Time Travel Restore, Zero-Copy Snapshot & Authorized View Setup" file="03-time-travel-and-authorized-view.sql" lang="sql" summary="Demonstrates point-in-time recovery from accidental corruption, long-term table snapshot creation, and safe partner view exposure." >}}
-- 1. Recover clean state from 15 minutes ago into a staging table (never overwrite blindly)
CREATE OR REPLACE TABLE `analytics_core.fact_orders_recovered`
PARTITION BY event_date
CLUSTER BY region, order_status AS
SELECT *
FROM `analytics_core.fact_orders`
FOR SYSTEM_TIME AS OF TIMESTAMP_SUB(CURRENT_TIMESTAMP(), INTERVAL 15 MINUTE)
WHERE event_date >= DATE_SUB(CURRENT_DATE(), INTERVAL 30 DAY);

-- 2. Create a zero-copy Table Snapshot for 90-day compliance rollback
CREATE SNAPSHOT TABLE `analytics_core.fact_orders_snap_monthly`
CLONE `analytics_core.fact_orders`
OPTIONS (
  expiration_timestamp = TIMESTAMP_ADD(CURRENT_TIMESTAMP(), INTERVAL 90 DAY)
);

-- 3. Create non-PII partner view in sharing dataset
-- (Then authorize analytics_sharing.v_partner_region_summary in analytics_core dataset IAM)
CREATE OR REPLACE VIEW `analytics_sharing.v_partner_region_summary` AS
SELECT
  event_date,
  region,
  order_status,
  COUNT(*) AS total_orders,
  SUM(amount_cents) AS gross_revenue_cents
FROM `analytics_core.fact_orders`
GROUP BY event_date, region, order_status;
{{< /arch-code >}}

---

## Next in This Series

With the analytical storage and governance foundation in place, **[Part 3](/blog/gcp-data-engineering-streaming-batch-ingestion-pubsub-dataflow/)** tackles real-time ingestion architecture: choosing cleanly between Pub/Sub BigQuery subscriptions, Cloud Dataflow, the BigQuery Storage Write API, and batch GCS load jobs.
