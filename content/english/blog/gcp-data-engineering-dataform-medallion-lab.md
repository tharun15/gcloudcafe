---
title: "Data Engineering on GCP (Part 6): Building a Medallion Lakehouse with Dataform (Hands-On Lab)"
meta_title: "GCP Dataform Lab: Medallion Lakehouse, SQLX & Assertions"
description: "An end-to-end architectural implementation of a BigQuery Medallion Lakehouse in Google Cloud Dataform: repository structure, incremental SQLX models, quarantine branching, assertions, and release workflows."
date: 2026-10-10
image: "/images/gcp-dataform-medallion-lab.jpg"
categories: ["Google Cloud", "Architecture"]
tags: ["Data Engineering", "GCP", "BigQuery", "Dataform", "SQL", "Hands-On Lab"]
author: tharun-vempati
featured: true
draft: false
series: "Data Engineering on Google Cloud"
series_order: 6
series_description: "A practical architecture and hands-on guide to Google Cloud data engineering: Cloud Storage landing, BigLake external connections, partitioned and clustered BigQuery tables, streaming ingestion pipelines, Medallion transformations, and Dataform SQLX pipelines."
series_image: "/images/series-images/gcp-data-engineering-series-poster.jpg"
faqs:
  - question: "How do you write data quality assertions in Google Cloud Dataform?"
    answer: "Declare built-in assertions (uniqueKey, nonNull, rowConditions) inside a SQLX config block, or create a dedicated type: 'assertion' SQLX file that queries invalid rows. Any returned row fails the assertion and blocks dependent downstream models."
  - question: "How do you handle schema changes and column additions in Dataform incremental tables?"
    answer: "Use Dataform compilation overrides or run a controlled full-refresh invocation when adding or altering columns on incremental targets so BigQuery reconciles the physical schema cleanly."
  - question: "Where does Dataform store compiled DAG execution artifacts?"
    answer: "Dataform compiles SQLX files into immutable Compilation Results stored in Google Cloud Dataform repository metadata, which can be executed by Release/Workflow Configurations or external orchestrators like Cloud Composer."
---

In [Part 5](/blog/gcp-data-engineering-transformations-dataform-dbt/), we established the Medallion contracts and incremental lookback patterns behind a reliable BigQuery transformation layer.

This lab translates that blueprint into a production **Google Cloud Dataform** repository—separating source declarations, incremental Silver deduplication, quarantine routing, circuit-breaker assertions, and Gold reporting marts.

```mermaid
flowchart TD
    Decl["1. Source Declarations<br/>analytics_bronze.raw_orders"]
    Silver["2. Silver Incremental Model<br/>analytics_silver.stg_orders"]
    Quar["2b. Quarantine Table<br/>analytics_quarantine.invalid_orders"]
    Assert["3. Quality Assertions<br/>Uniqueness · Freshness · Non-Negative"]
    Gold["4. Gold Business Mart<br/>analytics_gold.mart_daily_revenue"]

    Decl --> Silver
    Decl --> Quar
    Silver --> Assert --> Gold
```

---

## 1. Repository Layout and Environment Isolation

A disciplined Dataform repository separates **source declarations**, **layer folders**, and **assertions**, and never hardcodes production project IDs inside SQLX files.

Use `workflow_settings.yaml` to bind defaults (default project, region, default schema, assertion schema) so the exact same Git commit compiles cleanly into `dev` workspaces (`schemaSuffix: "_dev"`) and `prod` release configurations.

{{< arch-code title="Dataform Project Configuration (workflow_settings.yaml)" file="workflow_settings.yaml" lang="yaml" summary="Configures default GCP project, BigQuery location, schemas, and Dataform Core version for reproducible dev/prod compilation." >}}
defaultProject: my-gcp-analytics-prod
defaultLocation: US
defaultDataset: analytics_silver
defaultAssertionDataset: analytics_assertions
dataformCoreVersion: 3.0.0
{{< /arch-code >}}

---

## 2. Declaring Bronze Sources and Building Incremental Silver

Never reference raw Bronze tables with hardcoded backtick strings. Register them once in `definitions/sources/` with `type: "declaration"` so Dataform tracks full lineage across the DAG.

In `definitions/silver/stg_orders.sqlx`:
- Enforce strict typing and uppercase normalization.
- Filter out corrupt records (`amount_cents < 0` or null business keys) into a sibling **quarantine model** rather than letting them silently vanish or corrupt Gold sums.
- Scope updates using `updatePartitionFilter` so BigQuery only merges the trailing 3-day partition window.

{{< arch-code title="Bronze Declaration & Incremental Silver Model" file="stg_orders.sqlx" lang="sql" summary="Declares the raw Bronze source and builds a partitioned, deduplicated Silver table with 3-day incremental partition pruning." >}}
/*
Save source declaration in definitions/sources/raw_orders.sqlx:
config {
  type: "declaration",
  database: "my-gcp-analytics-prod",
  schema: "analytics_bronze",
  name: "raw_orders"
}
*/

config {
  type: "incremental",
  schema: "analytics_silver",
  name: "stg_orders",
  uniqueKey: ["event_id"],
  tags: ["silver", "daily"],
  bigquery: {
    partitionBy: "event_date",
    clusterBy: ["region", "order_status"],
    updatePartitionFilter: "event_date >= DATE_SUB(CURRENT_DATE(), INTERVAL 3 DAY)"
  },
  assertions: {
    uniqueKey: ["event_id"],
    nonNull: ["event_id", "order_id", "region", "event_date"]
  }
}

SELECT
  event_id,
  order_id,
  UPPER(TRIM(region)) AS region,
  UPPER(TRIM(order_status)) AS order_status,
  SAFE_CAST(amount_cents AS INT64) AS amount_cents,
  DATE(event_timestamp) AS event_date,
  event_timestamp,
  ingested_at
FROM ${ref("raw_orders")}
WHERE event_id IS NOT NULL
  AND SAFE_CAST(amount_cents AS INT64) >= 0
  ${when(incremental(), `AND DATE(event_timestamp) >= DATE_SUB(CURRENT_DATE(), INTERVAL 3 DAY)`)}
QUALIFY ROW_NUMBER() OVER (
  PARTITION BY event_id
  ORDER BY ingested_at DESC
) = 1
{{< /arch-code >}}

---

## 3. Wiring Assertions Before Gold Publication

Every Gold mart must explicitly depend on upstream assertions (`dependencies: ["assert_orders_business_rules"]`). That guarantees a broken upstream payload halts Gold updates instead of polluting executive dashboards.

{{< arch-code title="Custom Business-Rule Assertion (Dataform SQLX)" file="assert_orders_business_rules.sqlx" lang="sql" summary="Fails the pipeline if any confirmed order has zero/negative revenue or if expected daily freshness drops to zero rows." >}}
config {
  type: "assertion",
  schema: "analytics_assertions",
  name: "assert_orders_business_rules",
  tags: ["silver", "quality"]
}

-- Any row returned by this query fails the assertion and blocks Gold marts
SELECT
  event_id,
  order_id,
  order_status,
  amount_cents,
  "Confirmed order has non-positive amount" AS failure_reason
FROM ${ref("stg_orders")}
WHERE event_date >= DATE_SUB(CURRENT_DATE(), INTERVAL 3 DAY)
  AND order_status = "CONFIRMED"
  AND amount_cents <= 0
{{< /arch-code >}}

{{< arch-code title="Gold Daily Revenue Mart (Gated by Quality Assertions)" file="mart_daily_revenue.sqlx" lang="sql" summary="Publishes clean daily regional revenue metrics strictly after Silver deduplication and business-rule assertions pass." >}}
config {
  type: "table",
  schema: "analytics_gold",
  name: "mart_daily_revenue",
  tags: ["gold", "daily"],
  dependencies: ["assert_orders_business_rules"],
  bigquery: {
    partitionBy: "event_date",
    clusterBy: ["region"]
  }
}

SELECT
  event_date,
  region,
  COUNTIF(order_status = "CONFIRMED") AS confirmed_orders,
  COUNTIF(order_status = "CANCELLED") AS cancelled_orders,
  SUM(IF(order_status = "CONFIRMED", amount_cents, 0)) / 100.0 AS gross_revenue_usd
FROM ${ref("stg_orders")}
WHERE event_date >= DATE_SUB(CURRENT_DATE(), INTERVAL 365 DAY)
GROUP BY event_date, region
{{< /arch-code >}}

---

## 4. Separating Compilation from Execution in Production

A key operational strength of Google Cloud Dataform is decoupling **Release Configurations** (compiling a specific Git branch/tag into an immutable SQL artifact) from **Workflow Invocations** (executing that compiled graph on a schedule or via an external orchestrator).

- **In development:** Use isolated Dataform workspaces with schema suffixes so engineers never overwrite production tables.
- **In production:** Compile from `main` via a Release Configuration, grant the Dataform service account least-privilege BigQuery roles per dataset, and trigger invocations only after upstream ingestion prerequisites are verified.

---

## Next in This Series

Running Dataform on a blind cron schedule still fails whenever upstream partner files arrive late. In **[Part 7](/blog/gcp-data-engineering-pipeline-orchestration-composer-workflows/)**, we close the loop by orchestrating event-driven dependencies across Cloud Storage, BigQuery, and Dataform using **Cloud Composer (Managed Airflow)** and **Cloud Workflows**.
