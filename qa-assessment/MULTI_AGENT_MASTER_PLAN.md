# AMBURAX G-POS — MULTI-AGENT MASTER ENGINEERING PLAN

| Field | Value |
| :--- | :--- |
| **System** | AMBURAX G-POS (Next.js 16 / React 19 / Prisma / PostgreSQL 16) |
| **Orchestrator** | AGENT 00 — MASTER ENGINEERING ORCHESTRATOR |
| **Document Ref** | AMB-ORCH-MASTER-01 |
| **Date** | 2026-11-17T00:50:00+05:30 |
| **Canonical Repo** | `D:/amburax-projects/AMBURAX-PULSE/G-POS` |
| **Base Commit** | `b03c2e84030aec7f5311b40b5433a6937eea84fe` (`feature/garment-product-flow`) |
| **Current Phase** | **PHASE A — PARALLEL READ-ONLY DISCOVERY** |

---

## 1. Executive Program Mission & Objectives

AMBURAX G-POS is a high-reliability, multi-tenant retail POS and retail management platform designed for the Indian retail market (expanding internationally). The commercial objective is supporting **100+ stores in Year 1**, each with **10+ simultaneous POS terminals**, demanding sub-300ms checkout latency, zero financial variance, strict double-entry ledger invariants, and resilient offline-sync capability.

This master orchestration plan coordinates 11 specialised engineering agents across a 5-phase dependency-gated delivery cycle.

```mermaid
flowchart TD
    subgraph PhaseA["PHASE A: Parallel Read-Only Discovery (CURRENT)"]
        A0["Agent 00: Safety Gate & Reconciliation"] --> A1["Agent 01: Product Discovery & Gaps"]
        A0 --> A2["Agent 02: UI/UX Assessment"]
        A0 --> A3["Agent 03: Audit Engine Discovery"]
        A0 --> A5["Agent 05: Database Architecture Review"]
        A0 --> A7["Agent 07: Security & Isolation Audit"]
        A0 --> A8["Agent 08: Performance & Concurrency Profiling"]
        A0 --> A9["Agent 09: Code Quality & Strict Typing"]
        A0 --> A10["Agent 10: DevOps, Vercel & Container Readiness"]
    end

    subgraph PhaseB["PHASE B: Architecture & Contract Agreement"]
        PhaseA --> B1["API & Zod Contracts Agreement"]
        PhaseA --> B2["Database Constraints & Locking Hierarchy"]
        PhaseA --> B3["File Ownership Boundaries Map"]
        PhaseA --> B4["Owner Sign-Off on High-Risk Items"]
    end

    subgraph PhaseC["PHASE C: Parallel Implementation (Isolated Worktrees)"]
        PhaseB --> C1["Agent 02: POS UI/UX Refinement"]
        PhaseB --> C2["Agent 03: Audit Engine Implementation"]
        PhaseB --> C3["Agent 04: Backend API & Service Layer"]
        PhaseB --> C4["Agent 05: Database Migration & Indexing"]
        PhaseB --> C5["Agent 11: Technical Documentation Updates"]
    end

    subgraph PhaseD["PHASE D: Independent Cross-Verification"]
        PhaseC --> D1["Agent 06: Independent QA (Diffs, Vitest, E2E)"]
        PhaseC --> D2["Agent 07: Independent Security Verification"]
        PhaseC --> D3["Agent 08: Independent Benchmarking"]
        D1 -- Reject/Pass --> D4{"All Gates Pass?"}
    end

    subgraph PhaseE["PHASE E: Master Integration & Release Candidate"]
        D4 -- Yes --> E1["Agent 00: Clean Integration Merge"]
        E1 --> E2["Final Full Build & Regression Test"]
        E2 --> E3["Release Candidate Report & Owner Sign-Off"]
    end
```

---

## 2. Specialized Agent Roster & File Ownership Map

| Agent ID | Agent Role | Core Responsibilities | Primary Target File Domain | Primary Deliverable |
| :---: | :--- | :--- | :--- | :--- |
| **AGENT 00** | **Master Orchestrator** | Task allocation, safety gates, contracts, conflict resolution, final merge | `qa-assessment/*` | `MASTER_INTEGRATION_REPORT.md` |
| **AGENT 01** | **Product & Requirements** | SRS mapping, gap analysis, journey verification | `PROJECT-DOCUMENTATION/*` | `PRODUCT-REQUIREMENTS-AND-GAP-REPORT.md` |
| **AGENT 02** | **UI/UX Engineer** | POS keyboard workflows, offline UI states, design tokens, a11y | `apps/web/src/components/*`, `apps/web/src/app/pos/*` | `UI-IMPLEMENTATION-REPORT.md` |
| **AGENT 03** | **Audit Engine Engineer** | Immutability, provenance, tenant audit queries, outbox audit trails | `apps/web/src/server/audit/*`, `apps/web/src/server/events/*` | `AUDIT-ENGINE-IMPLEMENTATION-REPORT.md` |
| **AGENT 04** | **Backend / API Engineer** | Zod validation, idempotent checkout, service boundaries | `apps/web/src/server/sales/*`, `apps/web/src/app/api/*` | API contract & service code |
| **AGENT 05** | **Database Engineer** | Schema, indexes, query plans, lock hierarchy, connection pooling | `apps/web/prisma/*`, `apps/web/src/server/db.ts` | `DATABASE-ENGINEERING-REVIEW.md` |
| **AGENT 06** | **Independent QA Engineer** | Cross-verification, unit/component tests, Playwright E2E, bug reproduction | `apps/web/src/test/*`, `apps/web/e2e/*` | `INDEPENDENT-QA-AND-CROSS-VERIFICATION-REPORT.md` |
| **AGENT 07** | **Security Engineer** | Tenant isolation, RBAC, IDOR, input sanitization, secrets audit | `apps/web/src/server/auth/*`, `apps/web/src/middleware.ts` | `SECURITY-ASSESSMENT-REPORT.md` |
| **AGENT 08** | **Performance Engineer** | Concurrency benchmarks, latency profiling (p50/p95/p99), outbox throughput | Benchmarking scripts, load harnesses | `PERFORMANCE-AND-SCALABILITY-REPORT.md` |
| **AGENT 09** | **Code Quality Architect** | TypeScript strictness, architecture boundaries, circular deps | Entire workspace linting/typing | `CODE-QUALITY-AND-ARCHITECTURE-REPORT.md` |
| **AGENT 10** | **DevOps & Reliability** | Docker compose, Vercel build, Neon pooling, health checks | `Dockerfile`, `docker-compose.yml`, `scripts/*` | `DEVOPS-AND-RELIABILITY-REPORT.md` |
| **AGENT 11** | **Documentation Engineer** | ADRs, architecture diagrams, release notes, changelog | `PROJECT-DOCUMENTATION/*` | `DOCUMENTATION-UPDATE-REPORT.md` |

---

## 3. Strict Safety Gates & Rules of Engagement

1. **Repository Integrity:** Canonical repository is `D:/amburax-projects/AMBURAX-PULSE/G-POS`. Repository B is frozen and protected in backup `D:/AMBURAX-REPOSITORY-BACKUPS/G-POS/backup-20261115-193858`.
2. **Phase A Isolation:** Phase A is 100% read-only. No application code mutations.
3. **High-Risk Change Authorization:** Any modifications to sales transaction logic, inventory authority, GST calculation, payments, or Prisma schema require explicit Owner approval before implementation.
4. **Independent QA Authority:** AGENT 06 has full authority to reject any pull request or implementation that lacks test proof or exhibits regression risks.
