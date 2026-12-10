---
title: "Testing Multi-Agent AI in CI/CD: The Evaluation Runbook (Part 3)"
meta_title: "Testing Multi-Agent AI in CI/CD: Part 3 | Gcloudcafe"
description: "An architectural runbook for testing non-deterministic multi-agent systems in CI/CD: a 3-tier evaluation pyramid, trajectory precision with Google ADK, Vertex AI groundedness checks, and GitHub Actions quality gates."
date: 2026-10-13
last_modified: 2026-10-14
image: "/images/gemini-enterprise-multi-agent-evaluation-cicd-runbook.jpg"
categories: ["Google Cloud", "AI", "DevOps"]
tags: ["Multi-Agent Systems", "Google ADK", "Vertex AI", "CI/CD", "Testing", "Python", "GitHub Actions"]
author: tharun-vempati
featured: false
hero: false
draft: false
series: "Building AI Agents on Google Cloud"
series_order: 3
faqs:
  - question: "How do you test non-deterministic multi-agent systems in automated CI/CD pipelines?"
    answer: "Use a 3-tier testing pyramid: deterministic invariant tests (Pydantic schemas and policy rules) on every commit, trajectory evaluation (tool selection and arguments) on pull requests via Google ADK, and model-based groundedness and red-teaming via Vertex AI Evaluation on nightly schedules."
  - question: "What is the difference between trajectory evaluation and response evaluation in Google ADK?"
    answer: "Trajectory evaluation verifies the intermediate execution trace—confirming the agent called the right tools in the right sequence with valid parameters. Response evaluation scores the final synthesized output for accuracy, completeness, and groundedness."
  - question: "How do you prevent flaky CI test failures caused by LLM variance?"
    answer: "Pin temperature to 0.0, run deterministic contract checks before invoking models, mock or replay tool responses during PR gates, and enforce statistical threshold bands (such as ≥ 95% trajectory match) rather than exact string equality."
---

In [Part 1](/blog/gemini-agent-platform-express-mode-bootstrapping-offvia/) and [Part 2](/blog/gemini-enterprise-multi-agent-swarm-adk-mcp/), we built structured intent contracts and a multi-agent Supervisor swarm with Google ADK and MCP.

Deploying that swarm without automated evaluation creates a unique operational risk: **probabilistic coupling**. A one-line prompt edit in the Flight Specialist can subtly shift its output formatting, causing the Supervisor to invoke the Hotel Specialist with malformed dates or enter silent retry loops that double token spend.

Traditional `assert output == expected` unit tests fail because valid LLM phrasing varies between runs. This final part establishes a **cost-controlled, 3-tier CI/CD evaluation architecture** that catches regressions before merge.

---

## 1. The 3-Tier Multi-Agent Testing Pyramid

Running 200 live LLM-as-a-Judge evaluations on every `git push` stalls pull requests for 30 minutes and burns API budgets. Split evaluation into three distinct tiers by cost, speed, and blast radius:

```mermaid
flowchart TD
    T1["Tier 1 · Deterministic Invariants (Every Commit)<br/>Pytest + Pydantic Schemas + Policy Rules ($0 · Seconds)"]
    T2["Tier 2 · Trajectory + Tool Precision (Pull Request Gate)<br/>Google ADK Eval · 10–25 Golden Cases (Tool Order + Args)"]
    T3["Tier 3 · Groundedness + Red-Teaming (Nightly / Pre-Release)<br/>Vertex AI EvalTask · 100+ Cases (Safety · Cost · Latency)"]

    T1 --> T2 --> T3
```

- **Tier 1 (Every Commit — $0 Cost):** Validates Pydantic schemas, deterministic policy logic (`audit_trip_policy`), and runtime loop/timeout guards using standard `pytest` with zero LLM calls.
- **Tier 2 (Pull Request Gate):** Runs `adk eval` against 10–25 curated golden scenarios with cached/mocked MCP tool outputs. Evaluates **intermediate trajectories**—did the Supervisor call `flight_specialist` and `hotel_specialist` with valid schemas and run `audit_trip_policy` before replying?
- **Tier 3 (Nightly / Release Gate):** Runs **Vertex AI Evaluation (`EvalTask`)** against 100+ edge and adversarial prompts to score **groundedness** (ensuring zero fabricated flight numbers or prices), prompt-injection resilience, P95 latency, and token-budget regressions.

---

## 2. Evaluation Metrics and CI Gate Matrix

| Evaluation Dimension | Primary Metric | Target Threshold | CI Gate Action | Tier |
| :--- | :--- | :--- | :--- | :--- |
| **Schema Integrity** | Pydantic validation pass rate | 100% | Hard Block | Tier 1 (Commit) |
| **Budget Policy** | Deterministic policy enforcement | 100% (Zero tolerance) | Hard Block | Tier 1 (Commit) |
| **Tool Selection** | `tool_trajectory_avg_score` | ≥ 95% | Hard Block | Tier 2 (PR Gate) |
| **Argument Validity** | Tool parameter schema match | ≥ 95% | Hard Block | Tier 2 (PR Gate) |
| **Groundedness** | Vertex AI `groundedness` score | ≥ 0.90 (0–1 scale) | Hard Block | Tier 3 (Nightly) |
| **End-to-End Latency** | P95 workflow execution time | ≤ 6.0 s | Warn / Block | Tier 2 (PR Gate) |
| **Token Budget** | Mean tokens per request | ≤ 8,000 tokens | Alert on +20% jump | Tier 3 (Nightly) |

---

## 3. Automated PR Evaluation Lifecycle

When an engineer opens a pull request modifying prompts, tool schemas, or routing rules, CI executes fast deterministic tests first and only spends tokens on trajectory evaluation if Tier 1 passes cleanly:

```mermaid
sequenceDiagram
    autonumber
    participant Dev as Engineer
    participant CI as GitHub Actions
    participant T1 as Tier 1 (Pytest)
    participant T2 as Tier 2 (ADK Eval)

    Dev->>CI: Open Pull Request (Prompt / Agent Change)
    CI->>T1: Run deterministic schema + policy suite
    T1-->>CI: 100% Pass (1.5s, $0)
    CI->>T2: Run ADK trajectory eval on 20 golden cases
    T2-->>CI: Trajectory >= 95%, Latency <= 6s
    CI-->>Dev: PR Gate Green (Ready for Review)
```

---

## 4. Three Rules to Keep Agent CI Fast and Non-Flaky

1. **Test trajectories before final prose.** An agent can return a polite, plausible final paragraph while secretly making four redundant tool calls. Inspecting the intermediate tool-call trace catches efficiency and routing bugs immediately.
2. **Pin `temperature=0.0`, but never assert exact strings.** Even at zero temperature, distributed inference hardware can produce minor wording differences. Assert **structured fields, policy invariants, and trajectory match bands**.
3. **Include adversarial golden cases from day one.** Happy-path prompts hide real failures. Keep permanent test cases for impossible budgets, ambiguous dates, tool timeouts, and prompt injection embedded inside untrusted tool responses.

{{< arch-code title="Tier 1 Deterministic Policy & Schema Tests (Pytest)" file="test_deterministic_invariants.py" lang="python" summary="Zero-cost, millisecond-fast unit tests verifying budget guardrails and Pydantic contract boundaries on every commit." >}}
import pytest
from pydantic import ValidationError
from intent_contract import TripIntent
from supervisor_swarm import audit_trip_policy


def test_budget_policy_rejects_over_limit():
    result = audit_trip_policy(flight_usd=1450.0, hotel_total_usd=900.0, max_budget_usd=2200.0)
    assert result["compliant"] is False
    assert result["total_usd"] == 2350.0
    assert result["variance_usd"] == -150.0


def test_budget_policy_accepts_exact_cap():
    result = audit_trip_policy(flight_usd=1200.0, hotel_total_usd=1000.0, max_budget_usd=2200.0)
    assert result["compliant"] is True


def test_intent_contract_rejects_negative_budget():
    with pytest.raises(ValidationError):
        TripIntent(
            origin_city="San Francisco",
            destination_city="Tokyo",
            nights=4,
            max_budget_usd=-100.0,
        )
{{< /arch-code >}}

{{< arch-code title="Tier 2 ADK Golden Trajectory Eval Fixture" file="golden_trajectory_eval.json" lang="json" summary="Defines an expected multi-agent tool invocation sequence verified by adk eval on pull requests." >}}
[
  {
    "name": "tokyo_trip_budget_compliant_flow",
    "query": "Plan a 4-night trip from San Francisco to Tokyo under $2200 departing 2026-11-18 with free cancellation.",
    "expected_tool_use": [
      {
        "tool_name": "flight_specialist",
        "tool_input": {
          "origin_city": "San Francisco",
          "destination_city": "Tokyo"
        }
      },
      {
        "tool_name": "hotel_specialist",
        "tool_input": {
          "city": "Tokyo",
          "nights": 4,
          "free_cancellation": true
        }
      },
      {
        "tool_name": "audit_trip_policy"
      }
    ]
  }
]
{{< /arch-code >}}

{{< arch-code title="GitHub Actions 2-Stage PR Quality Gate" file="agent-eval-ci.yml" lang="yaml" summary="Runs Tier 1 deterministic pytest checks on every commit, then gates PR merges on Google ADK trajectory evaluation." >}}
name: Multi-Agent Evaluation Gate

on:
  pull_request:
    paths:
      - "agents/**"
      - "tests/**"

jobs:
  tier1-deterministic:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-python@v5
        with:
          python-version: "3.12"
      - run: pip install -r requirements.txt
      - name: Run Tier 1 deterministic schema & policy checks ($0)
        run: pytest tests/test_deterministic_invariants.py -v

  tier2-trajectory-eval:
    needs: tier1-deterministic
    runs-on: ubuntu-latest
    permissions:
      id-token: write
      contents: read
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-python@v5
        with:
          python-version: "3.12"
      - run: pip install -r requirements.txt
      - name: Authenticate via Workload Identity Federation
        uses: google-github-actions/auth@v2
        with:
          workload_identity_provider: ${{ secrets.GCP_WIF_PROVIDER }}
          service_account: ${{ secrets.GCP_EVAL_SA }}
      - name: Run Tier 2 ADK trajectory evaluation
        run: adk eval agents/travel_supervisor tests/golden_trajectory_eval.json
{{< /arch-code >}}

---

## Series Architecture Recap

| Series Part | Core Architectural Focus | Key Primitives |
| :--- | :--- | :--- |
| **Part 1 — Foundations** | Separate prototype sandboxes from enterprise IAM/VPC; enforce typed contracts before tool loops | Vertex AI Express Mode, `google-genai`, Pydantic v2 |
| **Part 2 — Multi-Agent Swarm** | Isolate specialist contexts under a Supervisor; keep credentials inside MCP server boundaries | Google ADK (`AgentTool`), FastMCP, runtime step caps |
| **Part 3 — CI/CD Evaluation** | Catch probabilistic regressions with a 3-tier pyramid (deterministic → trajectory → groundedness) | Pytest, `adk eval`, Vertex AI `EvalTask`, GitHub Actions WIF |
