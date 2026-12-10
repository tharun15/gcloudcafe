---
title: "Architecting a Production Multi-Agent Swarm with Google ADK & MCP (Part 2)"
meta_title: "Multi-Agent Swarm with Google ADK & MCP: Part 2 | Gcloudcafe"
description: "An architectural blueprint for multi-agent systems on Google Cloud: the Supervisor pattern with context isolation, Google ADK composition, MCP security boundaries, and runtime loop controls."
date: 2026-10-12
last_modified: 2026-10-13
image: "/images/gemini-enterprise-multi-agent-swarm-adk-mcp.jpg"
categories: ["Google Cloud", "AI", "Architecture"]
tags: ["Multi-Agent Systems", "Google ADK", "Model Context Protocol", "MCP", "Gemini 2.5 Pro", "Vertex AI", "BigQuery", "Python"]
author: tharun-vempati
featured: false
hero: false
draft: false
series: "Building AI Agents on Google Cloud"
series_order: 2
faqs:
  - question: "What is the difference between the Transfer Pattern and the Invocation Pattern in Google ADK?"
    answer: "The Transfer Pattern uses sub_agents to delegate execution to a specialized child agent. The Invocation Pattern wraps an agent as a callable tool using AgentTool so the supervisor retains conversational control while the specialist completes a bounded sub-task."
  - question: "Why use Model Context Protocol (MCP) instead of custom REST wrappers for agent tools?"
    answer: "MCP provides a standardized discovery and invocation protocol that decouples agent orchestration from backend database credentials, connection pools, and API clients. It does not replace IAM, authorization, rate limiting, or audit logging."
  - question: "How do you prevent infinite loops and token budget exhaustion in multi-agent systems?"
    answer: "Enforce deterministic runtime controls outside the prompt: cap maximum tool calls, track recursion depth, enforce per-step timeouts, detect repeated identical arguments, and halt or escalate on repeated failures."
---

In [Part 1](/blog/gemini-agent-platform-express-mode-bootstrapping-offvia/), we enforced structured intent contracts at the edge of our agent platform.

Once a workflow spans multiple enterprise domains—flight inventory, hotel availability, corporate budget compliance, and live BigQuery lookups—attaching eight or ten tools to a single monolithic prompt causes predictable degradation: bloated context windows, crossed constraints, and silent retry loops when one external API rate-limits.

This guide defines the **Supervisor + Specialist multi-agent architecture** using **Google Agent Development Kit (ADK)** and the **Model Context Protocol (MCP)**, focusing on **context isolation, tool security boundaries, and runtime loop guardrails**.

---

## 1. The Supervisor Pattern and Context Isolation

Unstructured peer-to-peer agent chatter is an anti-pattern in production—agents acknowledge each other, loop indefinitely, and burn tokens without converging.

Instead, anchor orchestration on a single **Supervisor Agent** that decomposes tasks, delegates bounded payloads to narrow specialists, and runs deterministic policy validation before responding:

```mermaid
flowchart TD
    Sup["Supervisor Agent (Google ADK)<br/>Plans · Delegates · Synthesizes"]
    F["Flight Specialist<br/>(Flight Tools Only)"]
    H["Hotel Specialist<br/>(Hotel Tools Only)"]
    P["Policy Validator<br/>(Deterministic Budget Rules)"]
    MCP1["Flight Inventory MCP Server"]
    MCP2["BigQuery Hotel MCP Server"]

    Sup --> F --> MCP1
    Sup --> H --> MCP2
    Sup --> P
```

**Why context isolation matters:** The Hotel Specialist needs `{city, neighborhood, nights, max_budget_usd}`—not 40 raw airline itinerary JSON records from the Flight Specialist. Passing strictly scoped inputs shrinks token cost, lowers latency, and prevents cross-domain hallucination.

| Dimension | Monolithic Single Agent | Supervisor + Specialists (ADK + MCP) |
| :--- | :--- | :--- |
| **Tool Accuracy** | Degrades as unrelated tool schemas accumulate | Each specialist sees only 2–4 narrowly scoped tools |
| **Model Tiering** | One flagship model runs every trivial lookup | Coordinate with Gemini 2.5 Pro; delegate focused extraction/tool tasks to Gemini 2.5 Flash |
| **Failure Isolation** | One API error pollutes the entire reasoning thread | Specialist failures stay contained and return structured errors to the Supervisor |
| **Credential Isolation** | Database keys often live in the agent runtime | Credentials stay isolated inside server-side MCP boundaries |

---

## 2. Google ADK Composition: Transfer vs. Invocation

Google ADK (`google-adk`) gives you a version-controlled, testable Python runtime with two core delegation patterns:

| Pattern | ADK Primitive | Who Owns Conversation State? | Best Fit |
| :--- | :--- | :--- | :--- |
| **Invocation Pattern** | `AgentTool(agent=specialist)` | **Supervisor retains full control**; specialist acts like a bounded function call | Structured sub-tasks (flight lookup, hotel lookup) where the supervisor must combine results |
| **Transfer Pattern** | `sub_agents=[specialist]` | Control hands off directly to the child agent | Multi-turn specialist flows (e.g., transferring a user to a dedicated billing or refund desk) |

For transactional multi-domain workflows, prefer **Invocation (`AgentTool`)** so the Supervisor always merges outputs and executes policy checks before replying.

---

## 3. MCP Tool Boundaries (and What MCP Does Not Replace)

The **Model Context Protocol (MCP)** standardizes how ADK agents discover tool schemas and invoke backend operations without writing bespoke glue code per database or SaaS API.

**Architectural boundary:** Keep database credentials, SQL templates, and connection pools strictly inside the **MCP server**, exposing only parameterized, read-only or policy-checked operations (`search_hotels_by_city`)—never raw arbitrary SQL execution.

> **Security reality check:** MCP is an integration protocol, **not a security control**. Production MCP servers still require caller authentication (Workload Identity / OAuth), least-privilege IAM, parameterized queries, rate limiting, and audit logging.

{{< arch-code title="Scoped BigQuery Hotel Inventory MCP Server" file="mcp_inventory_server.py" lang="python" summary="Exposes a single parameterized, read-only hotel search tool over MCP so BigQuery credentials and SQL stay completely outside the agent runtime." >}}
from typing import List, Dict, Any
from google.cloud import bigquery
from mcp.server.fastmcp import FastMCP

mcp = FastMCP("hotel-inventory-mcp")
bq_client = bigquery.Client()


@mcp.tool()
def search_hotels(city: str, max_nightly_usd: float, free_cancellation: bool = True) -> List[Dict[str, Any]]:
    """Search vetted hotels in BigQuery using strictly parameterized SQL."""
    query = """
        SELECT hotel_id, name, neighborhood, nightly_rate_usd, free_cancellation
        FROM `analytics_gold.hotel_inventory`
        WHERE LOWER(city) = LOWER(@city)
          AND nightly_rate_usd <= @max_rate
          AND (@free_cancel = FALSE OR free_cancellation = TRUE)
        ORDER BY nightly_rate_usd ASC
        LIMIT 5
    """
    job_config = bigquery.QueryJobConfig(
        query_parameters=[
            bigquery.ScalarQueryParameter("city", "STRING", city),
            bigquery.ScalarQueryParameter("max_rate", "FLOAT64", max_nightly_usd),
            bigquery.ScalarQueryParameter("free_cancel", "BOOL", free_cancellation),
        ]
    )
    return [dict(row) for row in bq_client.query(query, job_config=job_config).result()]


if __name__ == "__main__":
    mcp.run()
{{< /arch-code >}}

---

## 4. Runtime Guardrails: Never Trust Prompts to Stop Loops

Prompt instructions like *"Do not retry more than twice"* are advisory—models ignore them under API errors. Enforce **deterministic runtime limits** around every multi-agent invocation:

- **Hard step & tool-call ceiling** (e.g., max 6 tool calls per user turn).
- **Duplicate-call detection:** Halt immediately if a specialist invokes the same tool with identical arguments twice in a row.
- **Deterministic policy validation:** Evaluate budget caps, date consistency (`checkout > checkin`), and cancellation rules in plain Python—never leave financial compliance to an LLM's judgment.

{{< arch-code title="Google ADK Supervisor + Specialist Swarm with Deterministic Policy Check" file="supervisor_swarm.py" lang="python" summary="Composes isolated Flight and Hotel specialists via AgentTool under a Supervisor agent paired with a deterministic Python budget validator." >}}
from google.adk.agents import LlmAgent
from google.adk.tools.agent_tool import AgentTool


def audit_trip_policy(flight_usd: float, hotel_total_usd: float, max_budget_usd: float) -> dict:
    """Deterministic policy guardrail: enforces hard budget compliance in code."""
    total = round(flight_usd + hotel_total_usd, 2)
    compliant = total <= max_budget_usd
    return {
        "compliant": compliant,
        "total_usd": total,
        "max_budget_usd": max_budget_usd,
        "variance_usd": round(max_budget_usd - total, 2),
    }


flight_specialist = LlmAgent(
    name="flight_specialist",
    model="gemini-2.5-flash",
    instruction="Search non-stop flights matching origin, destination, and ISO dates. Return concise JSON options only.",
    tools=[],  # Attach Flight MCP toolset here
)

hotel_specialist = LlmAgent(
    name="hotel_specialist",
    model="gemini-2.5-flash",
    instruction="Search vetted hotels matching city, nights, and nightly rate limit. Return concise JSON options only.",
    tools=[],  # Attach BigQuery Hotel MCP toolset here
)

supervisor_agent = LlmAgent(
    name="travel_supervisor",
    model="gemini-2.5-pro",
    instruction=(
        "Coordinate trip planning in strict order: "
        "1) Call flight_specialist and hotel_specialist with minimal scoped inputs. "
        "2) Always invoke audit_trip_policy before proposing any itinerary. "
        "3) If policy fails, explain the budget gap clearly instead of inventing discounts."
    ),
    tools=[
        AgentTool(agent=flight_specialist),
        AgentTool(agent=hotel_specialist),
        audit_trip_policy,
    ],
)
{{< /arch-code >}}

---

## Next in This Series

Multi-agent architectures are **probabilistically coupled**: a small instruction change in one specialist can silently break downstream tool arguments or double token consumption. In **[Part 3](/blog/gemini-enterprise-multi-agent-evaluation-cicd-runbook/)**, we build a **3-tier evaluation pipeline and CI/CD quality gate** using Pytest, Google ADK (`adk eval`), and Vertex AI Evaluation.
