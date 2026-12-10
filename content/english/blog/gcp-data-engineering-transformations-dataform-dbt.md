---
title: "Data Engineering on GCP (Part 5): Medallion Architecture with Dataform and dbt"
meta_title: "GCP Data Engineering: Medallion Dataform & dbt Pipeline"
description: "An architectural guide to BigQuery transformation layers: Medallion contracts (Bronze, Silver, Gold), Dataform vs dbt trade-offs, incremental lookback windows, and data-quality assertions."
date: 2026-10-08
image: "/images/gcp-dataform-dbt-transformations.jpg"
categories: ["Google Cloud", "Architecture"]
tags: ["Data Engineering", "GCP", "BigQuery", "Dataform", "dbt", "SQL", "Architecture"]
author: tharun-vempati
featured: true
draft: false
series: "Data Engineering on Google Cloud"
series_order: 5
series_description: "A practical architecture and hands-on guide to Google Cloud data engineering: Cloud Storage landing, BigLake external connections, partitioned and clustered BigQuery tables, streaming ingestion pipelines, and Medallion transformations with Dataform and dbt."
series_image: "/images/series-images/gcp-data-engineering-series-poster.jpg"
faqs:
  - question: "What is Google Cloud Dataform and how does it compare to dbt on GCP?"
    answer: "Dataform is Google Cloud's native, serverless SQLX transformation service managed inside GCP with native IAM. dbt is an open-source transformation framework with multi-cloud adapter support and a larger community ecosystem. Both compile dependency DAGs whose SQL executes inside BigQuery."
  - question: "What is the Medallion Lakehouse architecture (Bronze, Silver, Gold)?"
    answer: "Bronze stores immutable, append-only raw ingestion records. Silver stores typed, deduplicated, conformed entity tables. Gold stores consumer-specific aggregated marts and KPIs ready for BI and finance reporting."
  - question: "How does Dataform execute incremental table transformations in BigQuery?"
    answer: "Dataform uses type: 'incremental' with a lookback filter inside incremental() blocks so each run processes only recent partitions instead of scanning and rebuilding multi-year history."
---

In [Part 3](/blog/gcp-data-engineering-streaming-batch-ingestion-pubsub-dataflow/) and [Part 4](/blog/gcp-data-engineering-streaming-pipeline-lab/), we built a decoupled ingestion path that lands raw and validated records continuously in BigQuery.

Ingestion alone never produces trustworthy analytics. Distributed producers emit retries, late-arriving updates, and unexpected null fields. Connecting executive dashboards directly to raw ingestion tables turns every upstream retry into inflated revenue or negative balances.

This guide defines the **transformation layer architecture** in BigQuery—how to enforce strict Medallion contracts, choose between **Dataform** and **dbt**, and run **incremental models** safely without full-table scan bills.

---

## 1. Medallion Layer Contracts (Bronze → Silver → Gold)

The value of Medallion architecture is not the naming convention—it is **explicit data contracts and failure isolation** between storage tiers:

```mermaid
flowchart TD
    Bronze["1. Bronze Layer · Immutable Raw Evidence (Append-Only)"]
    Silver["2. Silver Layer · Typed, Deduplicated, Conformed Entities"]
    Assertions["3. Quality Assertions · Circuit Breakers (Fail Fast)"]
    Gold["4. Gold Layer · Consumer-Scoped BI and Finance Marts"]

    Bronze --> Silver --> Assertions --> Gold
```

| Layer | Contract & Guarantees | Mutability & Rebuild Strategy | Allowed Consumers |
| :--- | :--- | :--- | :--- |
| **Bronze** | Exact raw evidence as received; may contain duplicates or schema quirks | Append-only; never mutated in place | Data engineers & transformation pipelines only |
| **Silver** | Strongly typed, deduplicated by business key, invalid rows isolated to Quarantine | Incremental `MERGE` with bounded partition lookback | Downstream Gold models & vetted data scientists |
| **Gold** | Pre-joined, metric-consistent business marts (revenue, churn, SLA) | Partitioned rebuilds or incremental aggregates | Looker, BI dashboards, finance, partner Authorized Views |

**Architectural rule:** Never point BI tools directly at Bronze tables. Bronze is **evidence for replay**, not a reporting contract.

---

## 2. Dataform vs. dbt on Google Cloud

First, clarify where compute runs: **neither Dataform nor dbt processes data itself.** Both tools compile version-controlled SQL templates into a dependency graph (DAG) and push the compiled SQL down to **BigQuery** for execution.

| Evaluation Criteria | Google Cloud Dataform | dbt Core / dbt Cloud |
| :--- | :--- | :--- |
| **Infrastructure & Auth** | Native serverless GCP service; zero extra servers; integrated GCP IAM & Secret Manager | Requires CI runner/Cloud Run (dbt Core) or third-party SaaS (dbt Cloud) |
| **Modeling Language** | SQLX (SQL + JavaScript config blocks) | SQL + Jinja templating |
| **Multi-Cloud Portability** | BigQuery-only | BigQuery, Snowflake, Databricks, Postgres, Redshift |
| **Ecosystem & Packages** | Focused native GCP feature set | Large package ecosystem (`dbt_utils`, `dbt_expectations`) |
| **Cost** | Free service layer (pay only for BigQuery slots/bytes scanned) | Free (dbt Core + runner cost) or per-seat SaaS licensing (dbt Cloud) |

**Architect's choice:** Standardize on **Dataform** when your warehouse is committed to BigQuery and you want zero-infra native IAM governance. Choose **dbt** when your organization runs multi-cloud warehouses or already maintains shared Jinja/dbt packages across teams.

---

## 3. Incremental Processing Without Breaking Late Arrivals

Rebuilding a multi-terabyte Silver table from scratch every hour burns slot capacity fast. Yet naive incremental filters (`WHERE ingested_at > MAX(ingested_at)`) silently corrupt metrics when late events arrive for yesterday's business date.

**Production pattern — Bounded Lookback + Unique Key Merge:**
1. Partition the target Silver table by `DATE(event_timestamp)`.
2. On incremental runs, scan a **bounded lookback window** (e.g., last 3 days of `event_date`) rather than only `> MAX(timestamp)`.
3. Deduplicate inside the window using `QUALIFY ROW_NUMBER()` and let Dataform/dbt `MERGE` by `uniqueKey` scoped strictly to those recent partitions.

{{< arch-code title="Incremental Silver Deduplication Pattern (Dataform SQLX)" file="silver-incremental-dedup.sqlx" lang="sql" summary="Deduplicates Bronze events over a 3-day partition lookback window so late-arriving records merge cleanly without full-table scans." >}}
config {
  type: "incremental",
  schema: "analytics_silver",
  name: "stg_orders",
  uniqueKey: ["event_id"],
  bigquery: {
    partitionBy: "event_date",
    clusterBy: ["region", "order_status"],
    updatePartitionFilter: "event_date >= DATE_SUB(CURRENT_DATE(), INTERVAL 3 DAY)"
  },
  assertions: {
    uniqueKey: ["event_id"],
    nonNull: ["event_id", "order_id", "event_date", "amount_cents"]
  }
}

SELECT
  event_id,
  order_id,
  UPPER(TRIM(region)) AS region,
  order_status,
  amount_cents,
  DATE(event_timestamp) AS event_date,
  event_timestamp,
  ingested_at
FROM ${ref("analytics_bronze", "raw_orders")}
${when(incremental(), `WHERE DATE(event_timestamp) >= DATE_SUB(CURRENT_DATE(), INTERVAL 3 DAY)`)}
QUALIFY ROW_NUMBER() OVER (
  PARTITION BY event_id
  ORDER BY ingested_at DESC
) = 1
{{< /arch-code >}}

---

## 4. Data-Quality Assertions as Pipeline Circuit Breakers

Data quality checks placed *after* publishing Gold marts only tell you that executives already saw bad numbers. Place **assertions directly between Silver and Gold**:

- **Structural checks:** `uniqueKey`, `nonNull`, and accepted status enums (`CONFIRMED`, `CANCELLED`, `REFUNDED`).
- **Business invariant checks:** Zero negative gross amounts, row-count freshness within expected SLA, and referential integrity against reference tables.
- **Circuit-breaker behavior:** If an assertion returns non-zero failing rows, halt downstream Gold publication immediately and alert engineering while yesterday's clean Gold partition stays intact.

---

## Next in This Series

In **[Part 6](/blog/gcp-data-engineering-dataform-medallion-lab/)**, we assemble a complete Google Cloud Dataform repository hands-on: configuring `workflow_settings.yaml`, building incremental Silver and Gold SQLX models, isolating invalid rows, and wiring assertions into release configurations.
