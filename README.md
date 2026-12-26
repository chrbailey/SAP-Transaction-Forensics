# SAP Transaction Forensics

> An open-source toolkit for reviewing ERP transactions and comparing SAP sales orders with Salesforce opportunities. Built by [Christopher Bailey](https://github.com/chrbailey).

### **[▶ Open the live demo — no install →](https://chrbailey.github.io/SAP-Transaction-Forensics/)**

[![SAP Transaction Forensics — live demo](demo/preview.svg)](https://chrbailey.github.io/SAP-Transaction-Forensics/)

**Which project do you need?** This one reads *transactions* (orders, deliveries,
invoices, journal entries, sales opportunities) to show what happened and why. To
find out which *features* of a system people actually use, and what should replace
the rest, use the sister project
[SaaS Rebuild](https://github.com/chrbailey/saas-rebuild). They are separate: they
share no code, and neither needs the other.

**Jump to:** [What you can do today](#what-you-can-do-today) ·
[What it connects to](#what-it-connects-to) ·
[Known gaps](#known-gaps) ·
[Everything in this repository](#everything-in-this-repository) ·
[Tool reference](#mcp-tools-reference)

## The Core Insight

> **Structured data tells you *what happened*. Unstructured text tells you *why*.**

Every enterprise system generates two kinds of data. Structured transactions —
timestamps, amounts, stage changes, user IDs — tell you the official story.
Unstructured text — the emails, Slack threads, tickets, meeting notes, timesheets,
SOWs, and order notes that surround those transactions — tell you what *actually*
happened. **The gap between them is where fraud, waste, and dysfunction hide.**

| Structured data says | Unstructured text reveals |
|---|---|
| "Deal in Negotiation for 6 months" | *"Customer said not ready — Sales moved it forward anyway. No sign-off."* |
| "Purchase Order created 03/15" | *"Requisition wasn't approved yet. Create the PO now, paperwork later."* |
| "Phase 2: On Track, Green" | *"We're 3 weeks behind. Tell the client we're on track while we figure it out."* |

The [field case studies](docs/CASE_STUDIES.md) describe consulting work that
informed the toolkit. The synthetic demo shows how to compare transaction
records and inspect the source details behind a timing discrepancy.

## The Problem

Existing forensic tools ship with hardcoded rules. "Flag invoices over $X." "Alert on vendor master changes." These rules miss new patterns and fire on irrelevant ones. Every ERP is different. Every client's fraud signature is different. A static rule engine cannot keep up.

## The Approach

This project has two layers:

1. **Detection layer** — 18 analysis/data MCP tools plus 9 governance tools implementing well-known forensic checks (SoD conflicts, conformance deviations, journal anomalies). Deterministic, tested, callable from Claude Code.
2. **Discovery layer** — a Worker/Critic/Ralph loop that proposes *new* patterns from your data, validates them against evidence, and grows a persistent pattern library. See [pattern-discovery/](pattern-discovery/).

The detection layer finds things you know to look for. The discovery layer finds things you didn't.

## What You Can Do Today

| You have | Start here | You get |
|---|---|---|
| Two minutes | [Open the live demo](https://chrbailey.github.io/SAP-Transaction-Forensics/) | A dashboard on made-up data. Nothing to install |
| Claude Code | [Drive it from Claude Code](#drive-it-from-claude-code-the-full-toolset) | 27 tools over 10,000 made-up SAP orders |
| SAP sales tables and order texts exported to CSV (VBAK, VBAP, STXH/STXL) | [Option B](#option-b-analyze-sap-sales-exports) | A report on phrases in order notes that go with delays |
| SAP finance tables exported to CSV (BKPF, BSEG) | [Option C](#option-c-check-sap-finance-exports) | Journal entry, segregation of duties and GL balance checks |
| An interest in Salesforce against SAP | [Option D](#option-d-analyze-salesforce-data) | A report on made-up data: stage order, timing gaps against SAP orders, ten planted scenarios |
| An Anthropic API key | [pattern-discovery/](pattern-discovery/) | New candidate patterns from the made-up Salesforce data, each tested by a critic |

## What It Connects To

There is no live connection to SAP, Salesforce or NetSuite in the server today. It
reads the bundled synthetic data or files you export.

| Source | Status | Detail |
|---|---|---|
| Synthetic SAP sales data | **Works** | Bundled. The server uses it unless told otherwise |
| SAP sales exports (CSV) | **Works with order texts** | Pattern engine, `--csv-mode`. It stops if no order has a text |
| SAP finance exports (CSV) | **Works** | MCP server, `SAP_ADAPTER=csv`. Reads BKPF, BSEG, SKA1, SKAT, CSKS, COEP and T001 |
| Salesforce | **Synthetic data only** | A generator and an analysis script. A REST client exists in source, but the server does not accept it |
| BPI Challenge 2019, SALT | **Demo scripts only** | Public datasets that you download first. See [Real SAP Data](#real-sap-data) |
| SAP ECC 6.0 over RFC | **Not connected yet** | The adapter is written, but the server stops at start-up with "not yet implemented" |
| S/4HANA over OData | **Not built** | Placeholder only |
| NetSuite | **Not built** | Three saved query definitions, with no client to run them |

## Known Gaps

Found by running the code. Read these before you rely on a result.

- **Conformance checking covers four steps of a sales order:** order, delivery, goods
  issue and invoice. The credit check, order confirmation, picking and payment are not in
  the data it reads, and the result lists them as `not_checked`. It always uses the
  built-in model for sales orders. `model_id` works for purchasing event logs only.
- **Nine evidence tools cannot be called yet.** They are built and tested, but not
  registered in the server. See
  [the list](#evidence-infrastructure-modules-not-yet-mcp-registered).
- **The default contradiction engine reports 5 of its 12 categories:** amount,
  quantity, date, sequence and entity. The other seven work only when their
  comparators are called directly.
- **The segregation of duties check sees FI documents only.** It reads who parked, posted
  and reversed each document in BKPF. Vendor master changes are not in that table, so the
  two vendor-and-payment conflicts find nothing in a normal export. Roles and
  authorizations are not read either.
- **The missing explanation check reads two fields:** the header text and the line texts.
  Long texts and attachments are not in BKPF or BSEG, so an entry explained only there is
  reported. It tests whether there is a text, not whether the text is true. Manual entries
  are recognized by nine transaction codes, such as FB50 and FB01.
- **The Salesforce report does not detect the ten planted scenarios.** It counts labels
  that the data generator wrote. The stage order checks and SAP timing gaps are computed.
- **The handoff packet's script needs a second extraction.** `verify-extractions.sh`
  compares two manifests. A reviewer has to run the extractions again to make the other one.
- **The MCP tools return document text as stored.** Only the pattern engine removes
  personal data.

More detail: [limitations](docs/limitations.md) and
[threat model](docs/threat_model.md).

## ▶ See It Working — No Install

**[Open the live demo dashboard →](https://chrbailey.github.io/SAP-Transaction-Forensics/)**

The seed-42 demo contains **214 synthetic Salesforce opportunities** and **33
SAP sales orders**. The cross-system check computes **two timing gaps** using
explicit record links. The dashboard displays each pair of IDs and the dates
behind the result. It also displays **117 planted scenario labels across 10
categories** as examples for exploration.

### Run the same dashboard locally

No SAP access required. Synthetic data included.

```bash
git clone https://github.com/chrbailey/SAP-Transaction-Forensics.git
cd SAP-Transaction-Forensics
pip install numpy pandas scipy scikit-learn faker click   # one-time
make demo-web                          # generate data → run forensics → open dashboard
```

`make demo-web` generates synthetic Salesforce + SAP data, runs the full forensic
analysis, and opens the dashboard at `http://localhost:8000`. To rebuild the data
without serving, use `make bake-demo`. To open the dashboard with zero setup, just
open `demo/index.html` in a browser — the findings are baked in.

### Drive it from Claude Code (the full toolset)

```bash
(cd mcp-server && npm ci && npm run build)
claude                                  # run from the repository root
```

Approve the project MCP server when prompted. It uses the bundled synthetic data.
Try asking Claude to look up sales order `0000000001` with `get_sales_doc_header`.

Full walkthrough: **[QUICKSTART.md](QUICKSTART.md)** · Five-question demo: **[scripts/demo-walkthrough.md](scripts/demo-walkthrough.md)** · Pattern discovery: **[pattern-discovery/README.md](pattern-discovery/README.md)**

### Full portfolio dashboard — 6 analysis lenses

Beyond the synthetic demo, the **[portfolio dashboard](demo/portfolio/index.html)**
(live at `/portfolio/`) presents six forensic lenses over **real** datasets. It was
consolidated here from the now-archived `transaction-forensics` repo so everything
lives in one place.

| Lens | Data source | Scale | Key finding |
|---|---|---|---|
| **Overview** | Architecture + thesis | — | Structured-vs-unstructured gap analysis |
| **CRM Pipeline** | Kaggle CRM Sales Opportunities | 8,800 opportunities | Win rates, velocity, quarter-end compression |
| **BPI Challenge** | BPI Challenge 2019 (4TU.ResearchData) | 251,734 POs · 1.6M events | 57K payment block removals, resource concentration |
| **IDES Compliance** | SAP IDES demo system | 3,132 cases (O2C + P2P) | **7 compliance violations** in SAP's own reference data |
| **Client Cases** | 3 anonymized engagements | 3M+ ERP rows | $103K savings, released credit holds, planned workarounds |
| **NLP Patterns** | Salesforce/HERB (HuggingFace) | 37,064 documents | 11 communication clusters, approval bottlenecks |

The NLP pipeline behind the last tab lives in **[`herb-nlp/`](herb-nlp/)**
(TF-IDF + KMeans, optional BERTopic, network + temporal analysis).

## Proven in the Field

Three real consulting engagements motivated this tool. Anonymized, but the figures
are actual. Full write-ups in **[docs/CASE_STUDIES.md](docs/CASE_STUDIES.md)**.

| Engagement | What structured data showed | What the text/forensics revealed | Result |
|---|---|---|---|
| **Healthcare — NetSuite license audit** (289 users) | A clean user list | 8 dormant full-access licenses, ~53 departed employees still licensed, 4 "approve-only" users | **$103,896/yr** savings · 14.4× ROI · 0.8-mo payback |
| **Manufacturer — help-desk ticket review** (2,525 tickets) | Normal operations | A plan for dummy MRP transactions, an item number nobody could explain, routine work marked "URGENT", 257 access requests | Pressure that the ERP did not show, found in ticket text |
| **Hardware manufacturer — ERP data review** (3M+ rows) | Orders shipped, invoiced, cleared | Orders shipped after finance released a credit hold, 97K return lines with a type but no cause, 7,610 deductions with a field for rerouted approvals | The status fields said what happened. The reasons were somewhere else |

They shaped the kinds of conflict this repo describes, such as policy override and
reality gap. The synthetic demo shows the timing-gap check on made-up data. It does
not recreate these engagements.

## What This Is Not

- **Not a general governance tool.** The server guards its own tools with a small [governance layer](#governance-promptspeak-integration). To approve the actions of AI agents in general, see [PromptSpeak](https://github.com/chrbailey/promptspeak-mcp-server).
- **Not a self-healing system.** It finds problems. Humans decide what to do.
- **Not a commercial product.** MIT licensed. Built by an independent consultant (Christopher Bailey, ERP Access Inc, 29 years in ERP — SAP, NetSuite, Oracle, Workday).

---

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)
[![Node.js](https://img.shields.io/badge/Node.js-20%20|%2022%20|%2024-green.svg)](https://nodejs.org/)
[![Python](https://img.shields.io/badge/Python-3.10%20|%203.11%20|%203.12-blue.svg)](https://www.python.org/)
[![Tests](https://img.shields.io/badge/tests-2094%20passing-brightgreen.svg)](https://github.com/chrbailey/SAP-Transaction-Forensics/actions/workflows/ci.yml)

---

## What's New: Evidence Infrastructure

Source modules that follow a finding from extraction to reviewer handoff, with a SHA-256 hash of each extraction.

| Feature | Description |
|---------|-------------|
| **Provenance Graph** | Field-level DAG tracing every finding to system/table/record/field/value/timestamp |
| **Extraction Registry** | 19 named, versioned extraction definitions: 13 for SAP, 3 for Salesforce, 3 for NetSuite |
| **Contradiction Engine** | 12-category typed taxonomy with risk scoring and type-specific weights |
| **Schema Validator** | 19-table IDES reference schema (438 fields) with pre-flight validation and customization detection |
| **Reality-Gap Detector** | Three-way gap analysis: reference models vs documented business rules vs actual event logs |
| **Finding Lifecycle** | 8-state machine with SQLite persistence, transition history, and deduplication |
| **Reviewer Handoff** | Self-contained packet that a reviewer can read without access to a model |
| **2,107 Passing Tests** | 1,665 MCP + 371 pattern engine + 44 synthetic data + 24 discovery + 3 viewer; 42 skipped |

The evidence infrastructure is implemented and tested as source modules. Its nine
tool definitions are not yet registered in the live MCP tool list; see
[QUICKSTART.md](QUICKSTART.md) for the currently callable tools.

### Sample Evidence Chain

An illustration of the format, not a real finding:

```
Finding: AMOUNT_DIVERGENCE on Sales Order 0000045123
  Evidence:
    Left:  SAP.VBAK.0000045123.NETWR = 125,000.00  (extracted 2025-09-15T14:22:00Z)
    Right: SFDC.Opportunity.006R00000123.Amount = 118,750.00  (extracted 2025-09-15T14:22:01Z)
    Delta: 5.3% ($6,250.00)
  Provenance:
    Extraction Path: sap.o2c.order-header v1.0
    Replay Hash: sha256:a7f3b2...
  State: CONFIRMED → REMEDIATION (transitioned 2025-09-16 by reviewer@corp.com)
```

---

## Alternative Paths (Without Claude Code)

If you're not using Claude Code, the underlying tools can still be run directly:

### Option A: Docker Compose (Browser UI)
```bash
docker-compose up --build
# Open browser to http://localhost:8080
```

### Option B: Analyze SAP Sales Exports

Put these CSV files in `input-data/`: `VBAK.csv` (order headers), `VBAP.csv` (items)
and `texts.csv` (order texts). `VBFA.csv` (document flow) is optional. The
[CSV import guide](docs/csv_import_guide.md) covers the export steps and the columns.

> **Always supply the texts.** The patterns come from them, so the run stops if no order
> has one. Orders without a text count in the averages, but not in any pattern, and the
> run says how many there are.

```bash
pip install numpy pandas scipy scikit-learn click   # one-time
cd pattern-engine
python3 -m src.main run --csv-mode --input-dir ../input-data --output-dir ../output
```

The report is written to `output/pattern_cards.md`. Personal data is redacted unless
you add `--mode raw_local`.

### Option C: Check SAP Finance Exports

The five [FI/CO tools](#fico-forensic-tools) need finance data, which the bundled
sales data does not contain. Export `BKPF` and `BSEG` as CSV, then change the `env`
block in [`.mcp.json`](.mcp.json) and restart Claude Code:

```json
"env": {
  "SAP_ADAPTER": "csv",
  "CSV_FILE_PATHS": "/full/path/BKPF.csv,/full/path/BSEG.csv"
}
```

Then ask Claude to run `analyze_journal_entries` or `analyze_sod`. In this mode the
sales order tools return nothing.

Include the text columns, `BKTXT` in `BKPF` and `SGTXT` in `BSEG`. `analyze_journal_entries`
then also reports manual and closing entries that nobody explained: every text is blank or
filler such as "." or "n/a". Without those columns it says how many entries it could not check.

> **Live SAP connection:** not available yet. `docker-compose --profile rfc up` and
> `SAP_ADAPTER=ecc_rfc` both stop with "not yet implemented". The RFC adapter is in
> `mcp-server/src/adapters/ecc_rfc`, and `demos/sap_rfc_test.ts` tests its connection
> (it needs the SAP NetWeaver RFC SDK). The [adapter guide](docs/adapter_guide.md)
> describes the design.

### Option D: Analyze Salesforce Data
```bash
# 1. Generate synthetic SFDC data (200 Opportunities, 10 planted anomaly patterns)
cd synthetic-data
python3 src/generate_sfdc.py --count 200 --accounts 50 --output sfdc_output/ --seed 42

# 2. Run the forensic analysis
cd ../pattern-engine
python3 scripts/analyze_sfdc.py
```

The script reads only the generated files in `synthetic-data/sfdc_output/`. For a
public CRM dataset instead, run `make demo-kaggle`.

---

## Evidence Infrastructure

These modules record where each value came from and carry it through to a reviewer packet. They are source modules with tests. [Known Gaps](#known-gaps) lists what is not wired up yet.

### Provenance Graph

Every finding traces back to specific fields in specific records in specific systems through a directed acyclic graph (DAG). Each extraction record captures:

- **System** - SAP, Salesforce, or NetSuite
- **Table** - Source table (e.g., VBAK, Opportunity)
- **Record ID** - Specific document or record
- **Field** - Individual field name
- **Value** - Extracted value at time of extraction
- **Timestamp** - When the extraction occurred
- **Replay Hash** - SHA-256 hash of the result, to compare against a second extraction

Export formats: DAG JSON (full graph), flat (tabular), Markdown (human-readable).

### Extraction Registry

19 named, versioned definitions describe what to read and from where. They are definitions only: nothing in the server runs them yet.

| Domain | Path | Description |
|--------|------|-------------|
| **SAP O2C** | `sap.o2c.order-header` | Sales order header fields (VBAK) |
| | `sap.o2c.order-items` | Line item details (VBAP) |
| | `sap.o2c.document-flow` | Document flow chain (VBFA) |
| | `sap.o2c.delivery-timing` | Requested vs actual delivery (LIKP/LIPS) |
| | `sap.o2c.invoice-timing` | Invoice creation and posting (VBRK/VBRP) |
| **SAP FI/CO** | `sap.fi-co.journal-entries` | Journal entry headers (BKPF) |
| | `sap.fi-co.line-items` | Journal line items (BSEG) |
| | `sap.fi-co.sod-users` | Segregation of duties analysis |
| | `sap.fi-co.gl-balances` | GL account balances |
| **SAP P2P** | `sap.p2p.purchase-orders` | Purchase order data (EKKO/EKPO) |
| | `sap.p2p.purchase-requisitions` | Purchase requisitions (EBAN) |
| | `sap.p2p.goods-receipts` | Goods receipt documents (MKPF/MSEG) |
| | `sap.p2p.invoice-verification` | Invoice verification (RBKP/RSEG) |
| **Salesforce** | `sfdc.pipeline.opportunities` | Opportunity pipeline data |
| | `sfdc.pipeline.stage-history` | Stage transition history |
| | `sfdc.pipeline.activities` | Tasks and events on records |
| **NetSuite** | `netsuite.user-audit.user-activity` | User activity audit trail |
| | `netsuite.user-audit.transaction-summary` | Transaction summaries |
| | `netsuite.user-audit.login-history` | Login and access history |

The same input gives the same output, so two extractions can be compared by their SHA-256 hash.

### Contradiction Engine

A comparator for each of 12 kinds of contradiction. The default engine reports the first two, `ENTITY_MISMATCH`, `QUANTITY_DIVERGENCE` and `TEMPORAL_IMPOSSIBILITY`. The others need a direct call.

| Category | What It Detects |
|----------|----------------|
| `AMOUNT_DIVERGENCE` | Dollar amounts that differ beyond tolerance across systems |
| `DATE_CONFLICT` | Dates that disagree between matched records |
| `STATUS_INCOMPATIBLE` | Status fields that cannot logically coexist |
| `ENTITY_MISMATCH` | Customer/vendor/material IDs that do not match across systems |
| `QUANTITY_DIVERGENCE` | Quantities that differ beyond tolerance |
| `APPROVAL_BYPASS` | Transactions that bypassed required approval steps |
| `TEMPORAL_IMPOSSIBILITY` | Events that occur in an impossible sequence |
| `DUPLICATE_REFERENCE` | Multiple records claiming the same reference number |
| `ORPHAN_RECORD` | Records in one system with no counterpart in the other |
| `RETROACTIVE_CHANGE` | Changes made to records after they were finalized |
| `SOD_VIOLATION` | Same user performing conflicting duties |
| `SCHEMA_GHOST` | Fields or values that reference non-existent schema elements |

Risk scoring uses type-specific weights. Severity levels: CRITICAL, HIGH, MEDIUM, LOW, INFO.

### Schema Validator

Pre-flight validation of extraction paths against client schemas before any data is pulled.

- **Reference schema**: 19 tables, 438 fields from an actual SAP IDES dump
- **Path validation**: Verifies that every field referenced by an extraction path exists in the client schema
- **Customization detection**: Identifies Z-tables, Z-fields, and custom namespaces
- **Gap reporting**: Shows exactly which fields are missing and which paths are affected

### Reality-Gap Detector

Three-way gap analysis comparing what should happen, what is documented, and what actually happens:

| Gap Type | Comparison | Example |
|----------|-----------|---------|
| **Design Gap** | Reference model vs documented rules | SoD policy exists but no enforcing control configured |
| **Compliance Gap** | Documented rules vs actual events | Three-way match required but invoices posted without GR |
| **Shadow Process** | Actual events vs all documented models | Goods receipts posted on weekends with no approval workflow |

Includes a rule parser with standard rulesets for SAP, NetSuite, and Salesforce.

### Finding Lifecycle Manager

8-state machine tracking every finding from detection through resolution:

```
DETECTED → TRIAGED → INVESTIGATING → CONFIRMED → REMEDIATION → RESOLVED
                 ↘                       ↘              ↗
              FALSE_POSITIVE         ACCEPTED_RISK
```

- SQLite persistence with full transition history (who, when, from-state, to-state)
- Deduplication prevents the same finding from being logged twice
- Four finding sources: contradiction, reality_gap, conformance, fi_co_anomaly
- Risk scores (0.0-1.0) computed from finding type and severity

### Reviewer Handoff Packets

Self-contained packets that a reviewer can read without access to a model:

- **Executive Summary** - Scope, systems analyzed, key metrics, risk distribution
- **Rendered Findings** - Each finding with severity, evidence tables, and provenance chain
- **Extraction Manifest** - Every extraction path used, with parameters and SHA-256 replay hashes
- **Reproduction README** - Step-by-step instructions to re-run the analysis independently
- **Reviewer Checklist** - 25-item verification checklist covering completeness, accuracy, and methodology

---

## SFDC Forensic Analysis

The Salesforce adapter maps Opportunity pipeline data through the same pattern engine used for SAP:

### Field Mapping (SFDC → SAP Normalized)

| SFDC Concept | SAP Equivalent | Mapping |
|---|---|---|
| Opportunity.Id | VBELN | Padded or cut to 10 characters |
| RecordType.Name | AUART | New Business→ZNEW, Renewal→ZREN, Upsell→ZUPS |
| Account.Id | KUNNR | Padded or cut to 10 characters |
| Opportunity.Amount | NETWR | Direct |
| Stage transitions | VBFA (doc flow) | Each stage change → flow entry |
| Task/Event | STXH/STXL (texts) | Activity subject + description → doc text |
| Account (safe fields) | KNA1 | Industry, State, Country only (no PII) |

### Cross-System Correlation

The live demo and `analyze_sfdc.py` match records by explicit ID only. The entity resolver in the server source can also match by:

1. **Explicit ID** (confidence 0.99) — `Opportunity.SAP_Order_Number__c == VBAK.VBELN`
2. **Proximity** (confidence 0.50-0.95) — Account name similarity + amount tolerance + date proximity
3. **Temporal sequence** (Phase 2) — Monotonic SFDC→SAP event chain validation

Anomalies detected across matched pairs:
- **Timing gaps** — SFDC close to SAP order creation > 30 days
- **Amount discrepancies** — SFDC Amount vs SAP NETWR > 5% tolerance
- **Sequence violations** — SAP order created before SFDC close
- **Missing handoffs** — SFDC Closed Won with no corresponding SAP order

### Planted Anomaly Patterns (Synthetic Data)

The SFDC generator plants 10 patterns at controlled rates and labels each one. The report counts those labels:

| Pattern | Rate | What It Represents |
|---|---|---|
| Stage skip | 5% | Conformance: mandatory stages bypassed |
| Quarter-end compression | 40% of won | Temporal: period-end deal clustering |
| Ghost pipeline | 10% of late-stage | Correlation: zero activities on active deals |
| Stage regression | 3% | Conformance: backward stage movement |
| Amount inflation | 8% | Correlation: >50% amount increase at close |
| Split deal | 6% | Cross-entity: same account, duplicate deals within 7 days |
| Speed anomaly | 5% | Temporal: created to closed in <3 days |
| Stale pipeline | 15% of open | Temporal: no movement for >90 days |
| Owner swap at close | 4% of won | Conformance: owner changes in final stage |
| Cross-system gap | 6% of SAP-linked | Cross-system: >30 day SFDC→SAP timing gap |

---

## What You Get

An illustration of the report. The numbers are made up:

```
+-----------------------------------------------------------------------------------+
|                              Pattern Discovery Report                              |
+-----------------------------------------------------------------------------------+
| Pattern: "Credit Hold Escalation"                                                  |
| ----------------------------------------------------------------------------------|
| Finding: Orders with 'CREDIT HOLD' in notes have 3.2x longer fulfillment cycles   |
|                                                                                    |
| Occurrence: 234 orders (4.7% of dataset)                                           |
| Sales Orgs: 1000 (64%), 2000 (36%)                                                 |
| Confidence: HIGH (p < 0.001)                                                       |
|                                                                                    |
| Caveat: Correlation only - does not imply causation                                |
+-----------------------------------------------------------------------------------+
```

**Key Features:**
- **Text Pattern Discovery** - Find hidden patterns in order notes, rejection reasons, and delivery instructions
- **Document Flow Analysis** - Trace complete order-to-cash chains with timing at each step
- **Outcome Correlation** - Identify text patterns that correlate with delays, partial shipments, or returns
- **Evidence-Based Reporting** - An evidence ledger lists the documents behind each pattern
- **Privacy-First Design** - Pattern engine reports are redacted by default

---

## v2.0 Features

### Natural Language Interface

Ask questions about your SAP processes in plain English. `ask_process` needs a
language model: a local Ollama, or an API key for OpenAI or Anthropic. The answer
below is an illustration:

```
User: "Why are orders from sales org 1000 taking longer to ship?"

System: Based on analysis of 5,234 orders:
- Average delay: 4.2 days vs 1.8 days for other orgs
- Root cause: 73% have "CREDIT HOLD" in notes
- Recommendation: Review credit check thresholds for org 1000

Confidence: HIGH | Evidence: 847 documents analyzed
```

Supports multiple LLM providers:
- **Ollama** (local, private) - Default for air-gapped environments
- **OpenAI** - For cloud deployments
- **Anthropic** (Claude) - Alternative cloud option

### OCEL 2.0 Export

Call `export_ocel` with `{"output_format":"jsonocel"}` for
[OCEL 2.0 JSON](https://www.ocel-standard.org/specification/formats/json/).
Save the returned `ocel` field as `orders.jsonocel`, then open it in PM4Py
with `pm4py.read_ocel2_json("orders.jsonocel")`.

Order-to-cash logs include order, delivery and invoice objects and optional line
items. Object attributes are snapshots. Their initial-value timestamp is the
OCEL epoch. The default order-to-cash response still uses the legacy `legacy`
field for existing callers. Order-to-cash selects unique orders from up to 200
document text search hits. BPI purchase-to-pay returns `ocel` with either option
and supports `max_traces`.

### Conformance Checking

Compare actual SAP processes against expected Order-to-Cash models. For sales orders it
covers four steps (see [Known Gaps](#known-gaps)). The report below shows the format,
not a real result:

```
Conformance Report: 94.2% (4,712 / 5,000 cases)

Deviations Detected:
├── CRITICAL: Invoice before Goods Issue (23 cases)
├── MAJOR: Skipped Delivery step (187 cases)
└── MINOR: Duplicate Order Created (78 cases)
```

- Pre-built O2C reference models (simple and detailed)
- Severity scoring: Critical / Major / Minor
- Deviation types: skipped steps, wrong order, missing activities

### Visual Process Maps

Generate process flow diagrams with bottleneck highlighting:

```mermaid
graph LR
    A[Order Created] -->|2.1 days| B[Delivery Created]
    B -->|0.5 days| C[Goods Issued]
    C -->|3.2 days| D[Invoice Created]

    style C fill:#f8d7da
```

- Output formats: Mermaid (Markdown), GraphViz (DOT), SVG
- Color-coded bottleneck severity (green/yellow/red)
- Timing annotations between process steps

### Predictive Monitoring

Scores each order with fixed, weighted rules. The model is not trained on your data,
so read the percentages as a ranking, not a forecast. An illustration:

```
Order 0000012345 - Risk Assessment:
├── Late Delivery: 78% probability (HIGH RISK)
│   └── Factors: credit_block, order_value > $50k
├── Credit Hold: 45% probability (MEDIUM RISK)
└── Est. Completion: 8.2 days
```

**Prediction Types:**
- **Late Delivery** - Probability based on case age, progress, stalls, rework
- **Credit Hold** - Likelihood based on credit check status, complexity
- **Completion Time** - Estimated hours remaining based on progress/pace

**25 Extracted Features:**
- Temporal: case age, time since last event, avg time between events
- Activity: milestones reached, rework detection, loop count, backtracks
- Resource: unique resources, handoff count
- Risk indicators: stalled cases, credit holds, rejections, blocks

---

## Why This Instead of S/4HANA?

| Consideration | S/4HANA Migration | Transaction Forensics |
|--------------|-------------------|---------------------|
| **Timeline** | 18-36 months | Hours to first insights |
| **Cost** | $10M-$100M+ | Free (MIT license) |
| **Risk** | Business disruption | Low - it reads exported files and writes nothing to SAP |
| **Data Location** | Cloud/hosted | Your own machine (see [data protection](#what-about-gdprdata-protection)) |
| **Prerequisites** | Greenfield/brownfield project | Table exports from your existing ECC 6.0 |
| **Process Visibility** | After migration | Before any changes |
| **Use Case** | Full transformation | Process discovery & optimization |

**This tool does not replace S/4HANA.** It helps you understand your current processes *before* making migration decisions - or find optimization opportunities in your existing ECC system.

---

## Installation

### Prerequisites
- Docker & Docker Compose (recommended)
- OR Node.js 20-25 and Python 3.10+ for local development

### Quick Install
```bash
git clone https://github.com/chrbailey/SAP-Transaction-Forensics.git
cd SAP-Transaction-Forensics
docker-compose up --build               # with Docker: viewer at http://localhost:8080
make demo                               # or without Docker: Python and Node.js
```

`install.sh` (macOS, Linux) and `install.ps1` (Windows) walk through the same setup.
Pick their `demo` mode. Their `rfc` mode leads to the connection that is not available yet.

### Detailed Setup
See [docs/adapter_guide.md](docs/adapter_guide.md) for:
- How the adapters are designed, and how to write one
- The SAP authorizations and BAPIs a live connection would use

For table exports, see the [CSV import guide](docs/csv_import_guide.md).

### LLM Configuration (v2.0)

Configure the natural language interface in `.env`:

```bash
# Option 1: Local Ollama (default, private)
LLM_PROVIDER=ollama
OLLAMA_HOST=http://localhost:11434
LLM_MODEL=llama3

# Option 2: OpenAI
LLM_PROVIDER=openai
LLM_API_KEY=<YOUR_OPENAI_KEY>
LLM_MODEL=<an OpenAI model>

# Option 3: Anthropic
LLM_PROVIDER=anthropic
LLM_API_KEY=<YOUR_ANTHROPIC_KEY>
LLM_MODEL=<a current Claude model ID>   # required: there is no default
```

For air-gapped environments, use Ollama with locally downloaded models.

---

## Demos

Scripts for each process mining tool. None needs SAP. Some need a language model or a dataset you download, as the table shows. Build the server first (`cd mcp-server && npm ci && npm run build`).

```bash
cd mcp-server

# Natural Language Interface - ask questions in plain English
npx tsx ../demos/ask_process_demo.ts
npx tsx ../demos/ask_process_demo.ts --interactive  # Interactive mode

# OCEL 2.0 Export - export to process mining standard format
npx tsx ../demos/export_ocel_demo.ts

# Conformance Checking - compare against O2C reference model
npx tsx ../demos/check_conformance_demo.ts

# Visual Process Maps - generate Mermaid flowcharts
npx tsx ../demos/visualize_process_demo.ts

# Predictive Monitoring - rule-based risk scores
npx tsx ../demos/predict_outcome_demo.ts
```

| Demo | Description | Needs |
|------|-------------|-------|
| `visualize_process_demo.ts` | Mermaid diagrams with bottleneck highlighting | Nothing |
| `predict_outcome_demo.ts` | Risk scores and alerts | Nothing |
| `check_conformance_demo.ts` | Deviation report format | Nothing |
| `ask_process_demo.ts` | Natural language questions | A language model |
| `export_ocel_demo.ts` | OCEL 2.0 export with object/event breakdown | BPI 2019 |
| `bpi_adapter_demo.ts` | Loads and summarizes the BPI data | BPI 2019 |
| `visualize_process_bpi_demo.ts` | Process maps with real P2P data | BPI 2019 |
| `predict_outcome_bpi_demo.ts` | Risk scores with real P2P data | BPI 2019 |
| `check_conformance_bpi_demo.ts` | Conformance on real P2P data | BPI 2019 |
| `ask_process_bpi_demo.ts` | Natural language questions on P2P data | BPI 2019 and a language model |
| `salt_adapter_demo.ts` | Real SAP O2C data from SALT | SALT |
| `sap_rfc_test.ts` | Tests an RFC connection | An SAP system and the NetWeaver RFC SDK |
| `forensic-intake.html` | Intake form for a new review. Open it in a browser | Nothing |

---

## Real SAP Data

### BPI Challenge 2019 (P2P)

Use real SAP Purchase-to-Pay data from the [BPI Challenge 2019](https://data.4tu.nl/articles/dataset/BPI_Challenge_2019/12715853) for testing with authentic business patterns.

```bash
# 1. Download BPI_Challenge_2019.xes from the link above into data/bpi/

# 2. Convert it (writes data/bpi/bpi_2019.json)
pip install pm4py
python scripts/convert-bpi-xes.py

# 3. Run demos with real P2P data
cd mcp-server
npx tsx ../demos/visualize_process_bpi_demo.ts 50
npx tsx ../demos/predict_outcome_bpi_demo.ts 30
```

**Dataset Statistics:**
| Metric | Value |
|--------|-------|
| Total cases | 251,734 |
| Total events | 1.5M+ |
| Unique activities | 42 |
| Process type | Purchase-to-Pay (P2P) |
| Source | Multinational coatings company |

**Activities include:** SRM workflows, Purchase Orders, Goods Receipts, Service Entries, Invoice Processing, Vendor interactions

---

### SALT Dataset (O2C)

Use real SAP ERP data from SAP's [SALT dataset](https://huggingface.co/datasets/SAP/SALT) on HuggingFace for testing with authentic business patterns.

### Quick Start

```bash
# 1. Install Python dependencies
pip install datasets pyarrow

# 2. Download SALT dataset
python scripts/download-salt.py

# 3. Run demo with real data
cd mcp-server
npx tsx ../demos/salt_adapter_demo.ts
```

### What's Included

SALT (Sales Autocompletion Linked Business Tables) contains:

| Table | Description | Records |
|-------|-------------|---------|
| I_SalesDocument | Sales order headers | ~1M+ |
| I_SalesDocumentItem | Order line items | ~5M+ |
| I_Customer | Customer master data | ~100K |
| I_AddrOrgNamePostalAddress | Address data | ~100K |

### Using the SALT Adapter

```typescript
import { SaltAdapter } from './adapters/salt/index.js';

const adapter = new SaltAdapter({
  maxDocuments: 10000,  // Limit for memory management
});

await adapter.initialize();

// Get real sales order data
const header = await adapter.getSalesDocHeader({ vbeln: '0000012345' });
const items = await adapter.getSalesDocItems({ vbeln: '0000012345' });

// Get dataset statistics
const stats = adapter.getStats();
console.log(`Loaded ${stats.salesDocuments} sales documents`);
```

### Limitations

SALT contains **sales orders only** (no deliveries or invoices). For full Order-to-Cash testing:
- Use SALT for sales order analysis and ML training
- Use synthetic adapter for complete O2C flow testing
- Combine both for comprehensive validation

### Why Use Real Data?

| Aspect | Synthetic Data | SALT Real Data |
|--------|---------------|----------------|
| Patterns | Random/artificial | Authentic business patterns |
| ML Training | Limited accuracy | Real-world feature distributions |
| Demos | Good for UI testing | Compelling for stakeholders |
| Validation | Functional testing | Business logic validation |

### Analysis Results

We've validated the MCP tools against real SAP datasets. View the detailed analysis:

| Dataset | System | Cases | Events | Key Findings | Report |
|---------|--------|-------|--------|--------------|--------|
| **SFDC Synthetic** | Salesforce | 214 | 2,417 | 10 anomaly patterns, 57% QE compression, 2 cross-system gaps | Run: `python3 pattern-engine/scripts/analyze_sfdc.py` |
| **BPI Challenge 2019** | SAP P2P | 251,734 | 1.6M | 42 activities, 64-day median throughput | [View →](docs/analysis/bpi-challenge-2019.md) |
| **SAP IDES O2C** | SAP O2C | 646 | 5,708 | 158 variants, bottlenecks identified | [View →](docs/analysis/order-to-cash.md) |
| **SAP IDES P2P** | SAP P2P | 2,486 | 7,420 | 7 compliance violations detected | [View →](docs/analysis/procure-to-pay.md) |

**Process Diagrams**: [Mermaid flowcharts for O2C and P2P](docs/analysis/process-diagrams.md)

**Validation baseline**: 2,107 tests pass and 42 are skipped — 1,665 MCP
server, 371 pattern engine, 44 synthetic data, 24 pattern discovery, and 3
viewer tests. Run them with `make test`. CI also builds the server, runs the demos, and scans JavaScript,
TypeScript, Python, and Actions with CodeQL.

---

## Security & Compliance

**This system is designed for enterprise security requirements.**

| Concern | How We Address It |
|---------|-------------------|
| **Data Access** | Read-only: no write operations, no arbitrary SQL. The unconnected RFC adapter uses read-only BAPIs |
| **Data Location** | Local by default; cloud LLM and SaaS adapters are opt-in |
| **Network** | No telemetry or phone-home; configured cloud providers require outbound access |
| **PII Protection** | The pattern engine redacts emails, phones, names and addresses by default. The MCP tools return text as stored |
| **Audit Trail** | Each tool call is logged with a timestamp |
| **Row Limits** | At most 200 rows per search |
| **Provenance** | SHA-256 hash of each extraction (source module, not yet in the server) |
| **Handoff Integrity** | Reviewer packets are self-contained. Hashes are compared by hand |

**See [SECURITY.md](SECURITY.md) for complete security documentation.**

---

## For SAP Basis Administrators

This section describes the RFC adapter, so you can review it before it is connected.
Nothing here is needed for CSV exports beyond display access to the tables.

### Required Authorizations

The RFC user requires **display-only** access to SD documents:

```
Authorization Object: S_RFC
  RFC_TYPE = FUGR
  RFC_NAME = STXR, 2001, 2051, 2056, 2074, 2077
  ACTVT = 16 (Execute)

Authorization Object: V_VBAK_VKO
  VKORG = [Your Sales Organizations]
  ACTVT = 03 (Display)

Authorization Object: V_VBAK_AAT
  AUART = * (or specific document types)
  ACTVT = 03 (Display)
```

**Copy-paste ready role template:** See [docs/SAP_AUTHORIZATION.md](docs/SAP_AUTHORIZATION.md)

### BAPIs Used (All Read-Only)

| BAPI | Purpose | Tables Accessed |
|------|---------|-----------------|
| `BAPI_SALESORDER_GETLIST` | List sales orders | VBAK |
| `SD_SALESDOCUMENT_READ` | Read order header/items | VBAK, VBAP |
| `BAPI_SALESDOCU_GETRELATIONS` | Document flow (VBFA) | VBFA |
| `BAPI_OUTB_DELIVERY_GET_DETAIL` | Delivery details | LIKP, LIPS |
| `BAPI_BILLINGDOC_GETDETAIL` | Invoice details | VBRK, VBRP |
| `READ_TEXT` | Long text fields | STXH, STXL |
| `BAPI_CUSTOMER_GETDETAIL2` | Customer master (stub) | KNA1 |
| `BAPI_MATERIAL_GET_DETAIL` | Material master (stub) | MARA |

The adapter also contains a helper for `RFC_READ_TABLE`, but nothing calls it.

---

## Architecture

```mermaid
flowchart LR
    subgraph inputs[Inputs]
        syn[Synthetic SAP data]
        fin[SAP finance CSV<br/>BKPF, BSEG]
        sales[SAP sales CSV<br/>VBAK, VBAP, texts]
        crm[Synthetic Salesforce data]
    end
    subgraph server[MCP server, TypeScript]
        gov[Governance checks] --> tools[18 data and analysis tools]
    end
    subgraph python[Python]
        engine[Pattern engine]
        script[Salesforce analysis script]
        disc[Pattern discovery]
    end
    claude[Claude Code] --> gov
    syn --> tools
    fin --> tools
    syn --> engine
    sales --> engine
    crm --> script
    syn -. SAP orders .-> script
    crm --> disc
    engine --> cards[Pattern cards] --> viewer[Web viewer]
    script --> dash[Demo dashboard]
    rfc[SAP over RFC, S/4HANA, NetSuite] -. not connected .-> tools
    ev[Evidence modules] -. not registered .-> tools
```

**How the parts work:**
1. The **MCP server** answers Claude Code. Each request passes the governance checks first.
2. The **pattern engine** groups order texts and tests each group against delays and outcomes. It writes pattern cards and an evidence ledger.
3. The **web viewer** shows the pattern cards on localhost.
4. The **Salesforce script** checks the order of sales stages, compares closed deals with SAP orders and feeds the demo dashboard.
5. **Pattern discovery** asks a model for new patterns and stores what its critic confirms or rejects.
6. The **evidence modules** (provenance, contradictions, findings, handoff) are tested on their own and wait to be registered.

See [docs/architecture.md](docs/architecture.md) for the original design.

---

## Everything in This Repository

| Folder or file | What it is | Status |
|---|---|---|
| [`mcp-server/`](mcp-server/) | The MCP server: 18 data and analysis tools, 9 governance tools, the adapters and the evidence modules | Works on synthetic data and finance CSV |
| [`pattern-engine/`](pattern-engine/) | Python engine that finds patterns in order texts, plus the Salesforce and Kaggle analysis scripts | Works on synthetic data and sales CSV |
| [`pattern-discovery/`](pattern-discovery/) | Worker, critic and router that propose new patterns and store them in SQLite | Needs an Anthropic API key |
| [`synthetic-data/`](synthetic-data/) | Generators for the made-up SAP and Salesforce data, and the bundled sample | Works |
| [`viewer/`](viewer/) | Local web page for the pattern cards | Works |
| [`demo/`](demo/) | The live dashboard, its baked findings and the [portfolio dashboard](demo/portfolio/index.html) | Published from `main` |
| [`demos/`](demos/) | Thirteen example files, one per tool or dataset | See [Demos](#demos) |
| [`herb-nlp/`](herb-nlp/) | Text analysis behind the portfolio's NLP tab | Run separately. Not in CI |
| [`data/kaggle-crm/`](data/kaggle-crm/) | Public CRM data for `make demo-kaggle` | Bundled |
| [`scripts/`](scripts/) | Rebuild the demo, convert the BPI file, download SALT, and the [demo walkthrough](scripts/demo-walkthrough.md) | Support files |
| `Makefile`, `cli.sh` | Shortcuts. Run `make help` or `./cli.sh help` | Works |
| `install.sh`, `install.ps1` | Guided setup for macOS, Linux and Windows | Use `demo` mode |
| `docker-compose.yml` | Data generator, server, pattern engine and viewer together | The `rfc` profile cannot start yet |

**Documents**

| Read this | For |
|---|---|
| [QUICKSTART.md](QUICKSTART.md) | First run with Claude Code |
| [CSV import guide](docs/csv_import_guide.md) | Exporting SAP tables and loading them |
| [Limitations](docs/limitations.md) | What the statistics can and cannot tell you |
| [SECURITY.md](SECURITY.md), [threat model](docs/threat_model.md) | Security design and how to report a problem |
| [SAP authorizations](docs/SAP_AUTHORIZATION.md), [adapter guide](docs/adapter_guide.md) | Reviewing the RFC design or writing an adapter |
| [Join maps](docs/join_maps.md) | How SAP sales documents link to each other |
| [Case studies](docs/CASE_STUDIES.md), [dataset results](docs/analysis/) | The consulting work, and the BPI and IDES analyses |
| [Readiness review](docs/GOVERNMENT-READINESS-REVIEW.md) | A July 2026 technical review. Some of its findings are now fixed |
| [CHANGELOG.md](CHANGELOG.md), [CONTRIBUTING.md](CONTRIBUTING.md) | What changed, and how to help |

---

## FAQ

### Is this tool officially supported by SAP?

No. This is an independent open-source project.

### Will this impact SAP system performance?

No. The tool does not connect to SAP. It reads table exports, so the only load is the
export itself. Run large exports outside peak hours.

### What SAP modules are supported?

SD (Sales & Distribution) and FI/CO (Financial Accounting / Controlling), from table exports. Purchase-to-pay analysis is available in the BPI 2019 demos. See [What It Connects To](#what-it-connects-to).

### Does this work with SAP on any database?

Yes. It reads files exported through SAP, so the database underneath does not matter.

### Can I run this in an air-gapped environment?

Yes. Install the packages or build the Docker images on a connected machine, then transfer them. The pattern engine, viewer and dashboard need no network. Claude Code, pattern discovery and cloud language models do.

### How do I validate the findings?

Take the document numbers from `evidence_ledger.json` and open them in SAP (VA03, VL03N,
VF03). Each pattern card also states how many documents it rests on, a confidence level
and its caveats.

For formal review, the handoff module can produce a self-contained packet with a
25-item reviewer checklist. The `generate_handoff_packet` MCP
definition exists in source but is not yet registered in the live server.

### What about GDPR/data protection?

- The pattern engine redacts personal data by default (`--mode shareable`)
- The MCP tools do not redact. What they return goes to the model that asked, so using Claude Code or a cloud language model sends it outside your network
- The pattern engine, viewer and demo dashboard send nothing out, and there is no telemetry. The portfolio dashboard loads its fonts from Google
- See [SECURITY.md](SECURITY.md) for compliance considerations

### Can I contribute or request features?

Yes. See [CONTRIBUTING.md](CONTRIBUTING.md) for guidelines. Feature requests via GitHub Issues.

---

## Governance (PromptSpeak Integration)

The MCP server includes a governance layer based on **PromptSpeak symbolic frames** for pre-execution blocking and human-in-the-loop approval workflows.

### Why Governance?

When AI agents access SAP data, you need controls to:
- **Prevent bulk extraction** - Hold requests for large date ranges or row counts
- **Protect sensitive data** - Require approval for searches containing PII patterns
- **Halt rogue agents** - Circuit breaker to immediately stop misbehaving agents
- **Audit everything** - Complete trail of all operations for compliance

### PromptSpeak Frames

Every operation has a symbolic frame indicating mode, domain, action, and entity:

```
Frame: ⊕◐◀α
       │ │ │ └── Entity: α (primary agent)
       │ │ └──── Action: ◀ (retrieve)
       │ └────── Domain: ◐ (operational)
       └──────── Mode: ⊕ (strict)
```

| Symbol | Category | Meaning |
|--------|----------|---------|
| `⊕` | Mode | Strict - exact compliance required |
| `⊘` | Mode | Neutral - standard operation |
| `⊖` | Mode | Flexible - allow interpretation |
| `⊗` | Mode | **Forbidden** - blocks all actions |
| `◊` | Domain | Financial (invoices, values) |
| `◐` | Domain | Operational (orders, deliveries) |
| `◀` | Action | Retrieve data |
| `▲` | Action | Analyze/search |
| `●` | Action | Validate |
| `α` `β` `γ` | Entity | Primary/secondary/tertiary agent |

### Hold Triggers

Operations are automatically held for human approval when:

| Trigger | Threshold | Example |
|---------|-----------|---------|
| Broad date range | >90 days | `date_from: 2024-01-01, date_to: 2024-12-31` |
| High row limit | >500 rows | `limit: 1000` (searches also refuse any limit above 200) |
| Sensitive patterns | SSN, credit card, password | `pattern: "social security"` |

### Governance Workflow

The design is below. Today the flow stops at "Approved": the approval is recorded, but
the request is not run, and repeating it creates a new hold.

```
Agent Request
     │
     ▼
┌─────────────┐     ┌─────────────┐
│ Circuit     │────▶│ BLOCKED     │ (if agent halted)
│ Breaker     │     └─────────────┘
└─────────────┘
     │ OK
     ▼
┌─────────────┐     ┌─────────────┐
│ Frame       │────▶│ BLOCKED     │ (if ⊗ forbidden)
│ Validation  │     └─────────────┘
└─────────────┘
     │ OK
     ▼
┌─────────────┐     ┌─────────────┐     ┌─────────────┐
│ Hold        │────▶│ HELD        │────▶│ Human       │
│ Check       │     │ (pending)   │     │ Approval    │
└─────────────┘     └─────────────┘     └─────────────┘
     │ OK                                      │
     ▼                                         ▼
┌─────────────┐                         ┌─────────────┐
│ EXECUTE     │◀────────────────────────│ APPROVED    │
└─────────────┘                         └─────────────┘
```

### Governance Tools

| Tool | Purpose |
|------|---------|
| `ps_precheck` | Dry-run: check if operation would be allowed |
| `ps_list_holds` | List pending holds awaiting approval |
| `ps_approve_hold` | Approve a held operation and run it once |
| `ps_reject_hold` | Reject a held operation with reason |
| `ps_agent_status` | Check circuit breaker state for an agent |
| `ps_halt_agent` | Immediately halt an agent (blocks all ops) |
| `ps_resume_agent` | Resume a halted agent |
| `ps_stats` | Get governance statistics |
| `ps_frame_docs` | Get PromptSpeak frame reference |

### Example: Hold and Approval Flow

```typescript
// 1. Agent makes a request that triggers hold
const result = await mcp.callTool('search_doc_text', {
  pattern: 'delivery',
  date_from: '2024-01-01',
  date_to: '2024-12-31',  // >90 days triggers hold
});
// Returns: { held: true, hold_id: 'hold_abc123', reason: 'broad_date_range' }

// 2. Supervisor reviews pending holds
const holds = await mcp.callTool('ps_list_holds', {});
// Returns: [{ holdId: 'hold_abc123', tool: 'search_doc_text', severity: 'medium' }]

// 3. Supervisor approves
const approved = await mcp.callTool('ps_approve_hold', {
  hold_id: 'hold_abc123',
  approved_by: 'supervisor@example.com'
});
// Returns: { success: true, allowed: true, auditId: 'audit_xyz789', result: [...] }
// One approval runs the search once. The same search made again is held again.
```

### Example: Emergency Agent Halt

```typescript
// Immediately block a misbehaving agent
await mcp.callTool('ps_halt_agent', {
  agent_id: 'agent-123',
  reason: 'Excessive query rate detected'
});

// All subsequent requests from this agent are blocked
const result = await mcp.callTool('get_doc_text', {
  doc_type: 'order',
  doc_key: '0000000001',
  _agent_id: 'agent-123'  // Identifies the agent
});
// Returns: { error: 'Governance Blocked', message: 'Agent halted: Excessive query rate' }

// Resume when issue is resolved
await mcp.callTool('ps_resume_agent', { agent_id: 'agent-123' });
```

---

## MCP Tools Reference

### SAP Data Tools

| Tool | Purpose | Returns |
|------|---------|---------|
| `search_doc_text` | Find documents by text pattern | doc_type, doc_key, snippet, match_score |
| `get_doc_text` | Get all text fields for a document | header_texts[], item_texts[] |
| `get_doc_flow` | Get order-delivery-invoice chain | chain with keys, statuses, dates |
| `get_sales_doc_header` | Order header details | sales_org, customer, dates, values |
| `get_sales_doc_items` | Order line items | materials, quantities, values |
| `get_delivery_timing` | Requested vs actual delivery | timestamps, variance analysis |
| `get_invoice_timing` | Invoice creation/posting | invoice dates, accounting refs |
| `get_master_stub` | Safe master data attributes | ID, industry, region, category (no names or addresses); hashed ID on request |

### Process Mining Tools (v2.0)

| Tool | Purpose | Returns |
|------|---------|---------|
| `ask_process` | Natural language queries | answer, confidence, evidence, recommendations |
| `export_ocel` | Export object-centric logs | OCEL 2.0 JSON with `output_format: "jsonocel"` |
| `check_conformance` | Compare against O2C model | conformance_rate, deviations, severity_summary, steps not checked |
| `visualize_process` | Generate process diagrams | Mermaid/DOT/SVG with bottleneck highlighting |
| `predict_outcome` | Rule-based outcome scoring | predictions, alerts, risk_levels, factors |

### FI/CO Forensic Tools

These need finance exports. See [Option C](#option-c-check-sap-finance-exports).

| Tool | Purpose | Returns |
|------|---------|---------|
| `analyze_journal_entries` | Journal entry anomaly detection, including entries without an explanation | anomalies, summary, limits |
| `analyze_sod` | Segregation of duties analysis | conflicts, violation_count, users |
| `analyze_gl_balances` | GL account balance analysis | balance_anomalies, trends |
| `get_fi_document` | Retrieve FI document details | header, line_items, amounts |
| `generate_fi_assessment` | FI/CO risk assessment report | assessment, findings, recommendations |

### Evidence Infrastructure Modules (Not Yet MCP-Registered)

These definitions and executors are implemented and tested in source, but they
are not included in the current `allTools` registry. They are not callable from
Claude Code until registration and adapter routing are completed.

| Tool | Purpose | Returns |
|------|---------|---------|
| `query_provenance` | Trace evidence chain for a finding | DAG/flat/Markdown with field-level provenance |
| `list_extraction_paths` | List available extraction paths | path definitions with system, version, fields |
| `run_extraction` | Execute a named extraction path | extracted records with provenance and replay hash |
| `detect_contradictions` | Cross-system contradiction detection | typed contradictions with severity and evidence |
| `validate_schema` | Pre-flight schema validation | path compatibility, missing fields, customizations |
| `analyze_reality_gaps` | Three-way gap analysis | design gaps, compliance gaps, shadow processes |
| `manage_finding` | Create/transition/query findings | finding state, history, risk score |
| `get_finding_summary` | Aggregated finding statistics | counts by state, source, severity, avg risk |
| `generate_handoff_packet` | Produce reviewer handoff packet | executive summary, findings, manifest, checklist |

### Governance Tools

| Tool | Purpose | Returns |
|------|---------|---------|
| `ps_precheck` | Check if operation would be allowed | wouldAllow, wouldHold, reason |
| `ps_list_holds` | List pending holds | Array of hold requests |
| `ps_approve_hold` | Approve a held operation and run it once | Approval record with auditId, and the operation's result |
| `ps_reject_hold` | Reject a held operation | Success boolean |
| `ps_agent_status` | Get agent circuit breaker state | isAllowed, state, haltReason |
| `ps_halt_agent` | Halt an agent immediately | halted, agent_id |
| `ps_resume_agent` | Resume a halted agent | resumed, agent_id |
| `ps_stats` | Get governance statistics | holds, haltedAgents, auditEntries |
| `ps_frame_docs` | Get PromptSpeak documentation | Frame format reference |

---

## License

MIT License - See [LICENSE](LICENSE)

This is enterprise-friendly open source:
- Use commercially without restriction
- Modify and distribute freely
- No copyleft obligations
- No warranty (provided as-is)

---

## Support

- **Documentation**: [docs/](docs/)
- **Issues**: GitHub Issues
- **Security**: See [SECURITY.md](SECURITY.md) for vulnerability reporting

---

## AI Authorship

This project was built with Claude Code (Anthropic). All commits are co-authored as reflected in git history. The architecture, design decisions, and analysis methodology are the author's; the implementation was pair-programmed with AI assistance.

---

## Disclaimer

This tool is provided as-is for process analysis purposes. It does not modify SAP data. Users are responsible for:
- Ensuring compliance with organizational data access policies
- Validating findings before making business decisions
- Proper configuration of SAP authorizations

**Correlation does not imply causation.** All pattern findings should be verified against actual business processes.
