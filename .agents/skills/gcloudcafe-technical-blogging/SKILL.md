---
name: gcloudcafe-technical-blogging
description: >-
  Architect-first blueprint for writing crisp, practical, high-authority technical blog posts
  for GCloudCafe. Enforces systems thinking, clean 1:1 Mermaid diagrams, collapsed downloadable
  arch-code drawers, zero raw HTML div bloat, and practical workflows.
---

# GCloudCafe Technical Blogging Skill (Architect-First Standard)

Use this skill whenever creating or refactoring architecture guides, engineering series, or practical labs for **gcloudcafe.com**.

## Core Editorial Standard

1. **Architect Mindset First**: Lead with real system boundaries, protocol/data flows, trade-offs, cost/latency drivers, and operational failure modes.
2. **Tight, Respectful Length**: Target **1,100 – 1,700 words** (~6–8 min read) per post. Split broader topics into clean series parts rather than writing 4,000–6,000 word walls.
3. **Zero AI-Template Fluff**:
   - No fictional 3 AM drama hooks or invented startup timelines.
   - No forced juvenile analogies (postcards, padlocks, passport control, bank vaults, wind tunnels).
   - No giant 2-column "5 Fatal Misconceptions" HTML box walls.
   - No manual HTML Tables of Contents (the site renders a native sidebar TOC).
4. **Zero Raw HTML `<div>` Hacks**: Write pure Markdown (headings, crisp paragraphs, concise bullet lists, comparison tables, blockquotes) plus **Mermaid diagrams** and **Hugo shortcodes**.
5. **No Raw LaTeX**: Hugo does not render KaTeX inside blog posts. Use plain Unicode symbols (`≥`, `≤`, `→`, `×`) instead of `$\ge$`.

---

## Reusable Site Components

### 1. Mermaid Diagrams (Global Render Hook + 1:1 Scaling)
Every ```` ```mermaid ```` block automatically uses `layouts/_default/_markup/render-codeblock-mermaid.html` and `layouts/partials/arch-content-scripts.html` (high-contrast Light/Dark GCloudCafe palette + exact 1:1 natural SVG width).

Guidelines for legible diagrams:
- Keep diagrams focused (**3–6 nodes** with short, crisp labels).
- Prefer `flowchart LR` for 3–4 step pipelines, `flowchart TD` for layered hierarchies, and `sequenceDiagram` for wire/control-plane protocols.
- Never put semicolons (`;`) inside Mermaid `sequenceDiagram` `Note over` lines (breaks Mermaid v10 parser), and use `+` or `and` instead of `&` inside Mermaid labels so SVG text never renders literal `&amp;`.

### 2. Downloadable Collapsed Code Artifacts (`{{< arch-code >}}`)
For architecture articles and multi-part series, wrap scripts, manifests, SQL, and Python implementations inside the reusable `arch-code` shortcode so readers get the **complete architectural mental model first** without code walls breaking reading flow, and can **1-click Download** or **Expand** (non-wrapped horizontal scroll) whenever needed:

```markdown
{{< arch-code title="Generate ECDSA Private Key & SAN CSR" file="generate-san-csr.sh" lang="bash" summary="Creates a P-256 key and SAN-compliant CSR ready for CA signing." >}}
#!/usr/bin/env bash
set -euo pipefail
openssl ecparam -name prime256v1 -genkey -noout -out api.key
{{< /arch-code >}}
```

*(Note: Short 1–3 line CLI exam tips in quick-reference series like EX280 may remain standard fenced code blocks where inline visibility is the core value.)*

---

## Article Flow Blueprint

1. **Direct Opening (3–5 lines)**: Name the real engineering problem and what architectural decision or workflow this part solves.
2. **Core Mental Model + 1 Readable Mermaid Diagram**: Establish boundaries, components, and data/control flow before touching implementation.
3. **Architecture & Decision Trade-Offs (2–4 Focused Sections)**: Crisp tables, key failure modes, and design rules.
4. **Downloadable Implementation Artifacts (`{{< arch-code >}}`)**: Placed right after the architectural section they implement (collapsed by default, non-wrapped, 1-click downloadable).
5. **Operational Failure Modes / Triage Table**: Exact errors → root causes → fixes.
6. **Crisp Series Bridge**: 2–3 lines pointing cleanly to the next part.
