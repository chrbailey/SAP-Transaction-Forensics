# Transaction Forensics

## Overview
Cross-system process forensics for SAP ERP, Salesforce CRM, and NetSuite.
Zero risk (read-only), zero cost (MIT license), zero migration required.

## Key Features:
- **Evidence-grade forensics** — Field-level provenance, SHA-256 replay hashing, self-contained handoff packets
- **Cross-system analysis** — SAP, Salesforce, NetSuite correlation with entity resolution
- **Natural language interface** for process questions
- **OCEL 2.0 export** for PM4Py/Celonis
- **Conformance checking** against O2C/P2P reference models
- **Visual process maps** with bottleneck highlighting
- **Rule-based outcome scoring** (weighted rules, not a trained model)
- **FI/CO forensic analysis** — Journal entries, segregation of duties, GL balances

## Quick Commands
```bash
# Demo mode (no SAP required)
docker-compose up --build

# One-command deterministic demo
make demo

# Analyze SAP sales exports (VBAK.csv, VBAP.csv and texts.csv in ./input-data).
# Patterns come from the texts: the run stops if no order has one.
cd pattern-engine && python3 -m src.main run --csv-mode --input-dir ../input-data --output-dir ../output

# Live RFC connection: not available. The server stops with "not yet implemented" for ecc_rfc.

# SFDC analysis
cd synthetic-data && python3 src/generate_sfdc.py --count 200 --accounts 50 --output sfdc_output/ --seed 42
cd ../pattern-engine && python3 scripts/analyze_sfdc.py

# Development
cd mcp-server && npm install && npm run dev

# Run tests
cd mcp-server && npm test
cd pattern-engine && pytest tests/ -v
```

## Architecture
```
transaction-forensics/
├── mcp-server/                 # MCP server with TypeScript
│   ├── src/
│   │   ├── index.ts            # Entry point (registers 27 tools; see note below)
│   │   ├── adapters/           # SAP (ECC RFC + S/4 OData stub), SFDC, SALT, BPI, CSV, synthetic
│   │   ├── conformance/        # Process conformance checking
│   │   ├── provenance/         # Provenance graph + replay hashing
│   │   ├── extraction-registry/# Named extraction paths (incl. NetSuite SuiteQL metadata)
│   │   ├── contradiction/      # Cross-system contradiction engine
│   │   ├── cross-system/       # Entity resolution across systems
│   │   ├── schema-validator/   # Schema validator (IDES reference)
│   │   ├── reality-gap/        # Three-way gap analysis
│   │   ├── finding-lifecycle/  # 8-state finding manager + SQLite
│   │   ├── handoff/            # Reviewer handoff packet generator
│   │   ├── governance/         # PromptSpeak integration
│   │   ├── llm/                # Natural language interface
│   │   ├── logging/            # Audit logger
│   │   ├── ocel/               # OCEL 2.0 export
│   │   ├── policies/           # Business rules / access limits
│   │   ├── prediction/         # ML predictions
│   │   ├── reports/            # FI/CO report generation
│   │   ├── tools/              # MCP tool definitions (FI/CO tools live here as analyze-*.ts)
│   │   ├── types/             # Shared TypeScript types (incl. fi-co types)
│   │   └── visualization/      # Process maps
├── pattern-engine/             # Pattern discovery engine (Python)
│   ├── scripts/                # analyze_sfdc.py, etc.
│   └── src/
├── viewer/                     # Web-based result viewer
├── synthetic-data/             # SAP + SFDC demo data generation
├── demos/                      # Example scripts (13 demos)
├── docs/                       # Documentation
│   ├── analysis/               # Analysis results
│   ├── plans/                  # Implementation plans
│   └── superpowers/            # Feature specs
├── scripts/                    # Utility scripts (BPI converter, SALT downloader)
└── data/                       # Real data adapters (SALT, BPI)
```

## Connection Methods
| Method | Use Case | Configuration |
|---|---|---|
| CSV Import | One-time analysis | Place files in `./input-data/` |
| SQLite | Demo/testing | Included IDES dump |
| RFC | Live SAP connection. Not available: the server rejects `ecc_rfc` | `.env.rfc` with SAP credentials |
| SFDC | Salesforce data | SFDC adapter with synthetic or real data |
| SALT | Real SAP data | HuggingFace SALT dataset |
| BPI 2019 | Real P2P data | BPI Challenge 2019 dataset |

## MCP Tools (Full List)

### SAP Data Tools
| Tool | Purpose |
|---|---|
| `search_doc_text` | Find documents by text pattern |
| `get_doc_text` | Get all text fields for a document |
| `get_doc_flow` | Get order-delivery-invoice chain |
| `get_sales_doc_header` | Order header details |
| `get_sales_doc_items` | Order line items |
| `get_delivery_timing` | Requested vs actual delivery |
| `get_invoice_timing` | Invoice creation/posting |
| `get_master_stub` | Safe master data attributes (no PII) |

### Process Mining Tools
| Tool | Purpose |
|---|---|
| `ask_process` | Natural language queries |
| `export_ocel` | Export to OCEL 2.0 format |
| `check_conformance` | Compare against O2C model |
| `visualize_process` | Generate process diagrams |
| `predict_outcome` | Rule-based outcome scoring |

### FI/CO Forensic Tools
| Tool | Purpose |
|---|---|
| `analyze_journal_entries` | Journal entry anomaly detection |
| `analyze_sod` | Segregation of duties analysis |
| `analyze_gl_balances` | GL account balance analysis |
| `get_fi_document` | FI document details |
| `generate_fi_assessment` | FI/CO risk assessment report |

### Evidence Infrastructure Tools
> Note: these nine tools are implemented and unit-tested but are **not yet
> registered** on the MCP server (`src/tools/index.ts` exposes 18 analysis + 9
> governance = 27 tools). Wiring them into the server is tracked in
> [docs/GOVERNMENT-READINESS-REVIEW.md](docs/GOVERNMENT-READINESS-REVIEW.md).
| Tool | Purpose |
|---|---|
| `query_provenance` | Trace evidence chain for a finding |
| `list_extraction_paths` | List available extraction paths |
| `run_extraction` | Execute a named extraction path |
| `detect_contradictions` | Cross-system contradiction detection |
| `validate_schema` | Pre-flight schema validation |
| `analyze_reality_gaps` | Three-way gap analysis |
| `manage_finding` | Create/transition/query findings |
| `get_finding_summary` | Aggregated finding statistics |
| `generate_handoff_packet` | Produce reviewer handoff packet |

### Governance Tools
| Tool | Purpose |
|---|---|
| `ps_precheck` | Dry-run operation check |
| `ps_list_holds` | List pending holds |
| `ps_approve_hold` / `ps_reject_hold` | Approve a held request and run it, or reject it |
| `ps_agent_status` | Check agent state |
| `ps_halt_agent` / `ps_resume_agent` | Emergency controls |
| `ps_stats` | Governance statistics |
| `ps_frame_docs` | PromptSpeak reference |

## Development Guidelines
- Always run tests after changes: `cd mcp-server && npm test`
- Privacy by default — PII redaction enabled, shareable output mode available
- Evidence-based — Every pattern links to specific documents with field-level provenance
- Read-only — Never modify SAP/SFDC/NetSuite data

## Environment Variables
```bash
# LLM providers (choose one)
OLLAMA_HOST=http://localhost:11434      # Local, private (default provider)
LLM_PROVIDER=ollama                     # or openai, anthropic
LLM_MODEL=llama3                        # Required for anthropic: there is no default
OPENAI_API_KEY=sk-...                   # Cloud option
ANTHROPIC_API_KEY=sk-ant-...            # Cloud option

# SAP RFC (optional) — see .env.rfc.example for the full list
SAP_RFC_ASHOST=...
SAP_RFC_SYSNR=00
SAP_RFC_CLIENT=100
SAP_RFC_USER=...
SAP_RFC_PASSWD=...
SAP_RFC_LANG=EN
```
