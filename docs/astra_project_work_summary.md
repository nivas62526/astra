# ASTRA Project: Comprehensive Architecture & Progress Report

---

## Executive Summary

**ASTRA** is an enterprise-grade financial intelligence, algorithmic decision-making, and multi-device autonomous automation platform. It fuses high-frequency market analytics, macroeconomic reasoning, deterministic decision pipelines, autonomous local execution, and multimodal conversational AI across Web, Desktop, and Mobile interfaces.

The platform is designed around strict deterministic guarantees, traceable audit logs, zero fabricated intelligence, and zero-trust device execution boundaries.

---

## System Architecture

```mermaid
graph TD
    subgraph Clients ["Client Applications"]
        WEB["Angular 19 Web App"]
        DESK["Windows Desktop App (Flutter)"]
        MOB["Android App (Flutter)"]
    end

    subgraph Gateway ["API & Communication Gateway"]
        HTTP_GW["REST API Gateway (NestJS)"]
        WS_GW["Automation WebSocket Gateway (/ws/automation)"]
    end

    subgraph CoreBackend ["ASTRA Core Backend Engine"]
        FND["Foundation & Security (RBAC / Context / Audit)"]
        JARVIS["JARVIS Agent Engine (Turn 1.0)"]
        AUTO["Automation Engine (Workflow Executor)"]
        MIS["Market Intelligence System (Stages 1–20)"]
    end

    subgraph DataTier ["Persistence & Data Fabric"]
        PG[("PostgreSQL + PostGIS")]
        REDIS[("Redis (Queue / Cache)")]
        MONGO[("MongoDB (Document Store)")]
        QDRANT[("Qdrant (Vector Engine)")]
    end

    subgraph AI ["AI & Model Infrastructure"]
        MINI_LLM["Astra Mini LLM (PyTorch Engine)"]
    end

    WEB --> HTTP_GW
    MOB --> HTTP_GW
    DESK --> HTTP_GW
    DESK <-->|WebSocket Stream| WS_GW

    HTTP_GW --> FND
    WS_GW --> AUTO
    FND --> JARVIS
    FND --> MIS
    FND --> AUTO

    JARVIS --> MINI_LLM
    MIS --> MINI_LLM

    FND --> PG
    FND --> REDIS
    FND --> MONGO
    MIS --> QDRANT
```

---

## Technical Stack & Matrix

| Component | Technology | Role |
| :--- | :--- | :--- |
| **Backend Core** | NestJS 11, TypeScript, RxJS | Distributed modular API server & orchestrator |
| **Relational Database** | PostgreSQL 16 + PostGIS, Prisma ORM | Relational entities, identity, automation tasks, audit logs |
| **Document Database** | MongoDB | Semi-structured financial reports & document storage |
| **Memory & Queues** | Redis (ioredis / BullMQ) | State management, distributed locks, retry queues |
| **Vector Engine** | Qdrant | Embedding search, historical similarity, document RAG |
| **Desktop Application**| Flutter 3, Dart, C++ / Win32 | Native Windows agent (`astra_desktop.exe`), TTS, execution channel |
| **Mobile Application** | Flutter 3, Dart, Android SDK | Android voice assistant, remote turn management |
| **Web Portal** | Angular 19, TypeScript, Vanilla CSS | Institutional trading & automation management console |
| **Proprietary AI** | Python 3, PyTorch | Astra Mini LLM (custom tokenizer, training, inference) |

---

## 1. Foundation & Security Layer

The Foundation Layer establishes operational boundaries and cross-cutting capabilities used by all upstream intelligence and automation services.

* **Centralized Configuration & Safe Startup**: Environment-driven validated settings for all database adapters, storage locations, and security policies ([foundation-configuration.md](file:///c:/Users/LAKSHMI%20NIVAS%20REDDY/Documents/ASTRA/docs/foundation-configuration.md)).
* **Context & Request Tracing**: Correlated `requestId`, `traceId`, user UEID, client timestamp, and route context injected into structured JSON logs and audit streams.
* **Identity & Access Control (RBAC)**: Fine-grained permission system utilizing `@RequestActor` and `@RequirePermission` decorators ([identity](file:///c:/Users/LAKSHMI%20NIVAS%20REDDY/Documents/ASTRA/backend/src/identity)).
* **Resilient Infrastructure**:
  * Redis-backed job queues with exponential backoff and dead-letter handling.
  * Qdrant collection safeguards preventing bind-mount corruption on Windows.
  * MongoDB document indexes and schema validation.
* **Health & Observability**:
  * Liveness probe: `GET /api/v1/health/live`
  * Readiness probe: `GET /api/v1/health/ready` (validates Postgres, Redis, Mongo, and Qdrant)
  * In-process HTTP request and system metrics: `GET /api/v1/system/metrics`

> [!NOTE]
> The Foundation Gate passed full qualification on October 4, 2026, confirming zero service failures across all four databases before downstream layers were initiated.

---

## 2. Market Intelligence System (MIS — Stages 1 to 20)

A 20-stage quantitative intelligence engine built in [backend/src/market-intelligence](file:///c:/Users/LAKSHMI%20NIVAS%20REDDY/Documents/ASTRA/backend/src/market-intelligence) delivering auditable, reproducible market intelligence without hallucinated claims:

```mermaid
flowchart LR
    subgraph Data ["Stages 1-6: Signal & Data"]
        S1["S01: Normalization"] --> S2["S02: Data Quality"]
        S2 --> S3["S03: Technicals"]
        S3 --> S4["S04: Liquidity"]
        S4 --> S5["S05-06: Patterns"]
    end

    subgraph Context ["Stages 7-13: Deep Context"]
        S5 --> S7["S07: Market Regime"]
        S7 --> S8["S08: Historical Similarity"]
        S8 --> S9["S09: Fundamentals"]
        S9 --> S10["S10: News Intelligence"]
        S10 --> S11["S11-12: Macro & Intermarket"]
        S11 --> S13["S13: Sector Dynamics"]
    end

    subgraph Decision ["Stages 14-20: Synthesis & Delivery"]
        S13 --> S14["S14: Evidence Fusion"]
        S14 --> S15["S15-16: Scenarios"]
        S15 --> S17["S17: Risk Intelligence"]
        S17 --> S18["S18: Confidence & Calibration"]
        S18 --> S19["S19: Deterministic Explanation"]
        S19 --> S20["S20: Delivery & Report Engine"]
    end
```

### Key Stages Highlights
* **Stages 1–6 (Data & Structure)**: Cleans tick/OHLCV feeds, assesses data anomalies, calculates dynamic volatility envelopes, evaluates order-book liquidity structure, and validates recurring price patterns.
* **Stages 7–13 (Context & Regimes)**: Classifies regimes (Trending, Mean-Reverting, High-Vol Volatility Shock), queries high-dimensional embeddings for historical match vectors, fuses financial statement metrics, and assesses macro rate/currency headwinds.
* **Stages 14–17 (Synthesis & Risk)**: Fuses conflicting signals with Bayesian weighting, simulates alternate market trajectory scenarios, and imposes mandatory hard-risk limits (drawdown thresholds, circuit breakers).
* **Stage 18 (Confidence & Calibration Engine)**: Produces granular confidence vectors for freshness, regime stability, and scenario support, deliberately distinguishing evidence confidence from probabilistic outcomes.
* **Stage 19 (Explanation & Reasoning Engine)**: Deterministic, LLM-hallucination-free reasoning layer outputting verified factual assertions backed by primary citations.
* **Stage 20 (Market Report & Delivery Engine)**: Assembles immutable, idempotent report snapshots with cross-stage version matching and hard-risk veto authority.

---

## 3. Automation Engine & Desktop WebSocket Channel

The task automation subsystem bridges cloud decision-making with local workstation execution:

* **Workflow Orchestration**: Built [AutomationTaskService](file:///c:/Users/LAKSHMI%20NIVAS%20REDDY/Documents/ASTRA/backend/src/automation/automation-task.service.ts) and [WorkflowExecutorService](file:///c:/Users/LAKSHMI%20NIVAS%20REDDY/Documents/ASTRA/backend/src/automation/workflow-executor.service.ts) supporting state transitions (`PENDING`, `DISPATCHED`, `RUNNING`, `SUCCESS`, `FAILED`, `CANCELLED`).
* **Bidirectional WebSocket Gateway**: [DesktopChannelGateway](file:///c:/Users/LAKSHMI%20NIVAS%20REDDY/Documents/ASTRA/backend/src/automation/desktop/desktop-channel.gateway.ts) (`/ws/automation` via native `WsAdapter`):
  * **Registration & Auth**: Verifies actor credentials and confirms hardware device ownership against `JarvisDevice` records.
  * **Targeted Dispatch**: Dispatches tasks to specific device UEIDs or falls back to any qualified online desktop session.
  * **Execution Safety**: Enforces single-execution concurrency guards, automatic execution timeout tracking with `timedOutAt` timestamps, and graceful disconnect sweeps.
* **Comprehensive Test Suite**: Implemented tests for all **A01–A21** automation edge cases (duplicate reports, unexpected disconnects, timeout recoveries, registration race conditions).

---

## 4. JARVIS Multimodal Conversational System

* **Turn 1.0 Specification**: Formalized `POST /api/v1/jarvis/turns` handling multi-device conversational turns with bounded contextual recall ([JARVIS-COMMUNICATION-CONTRACT-v1.md](file:///c:/Users/LAKSHMI%20NIVAS%20REDDY/Documents/ASTRA/docs/jarvis/JARVIS-COMMUNICATION-CONTRACT-v1.md)).
* **Device Registration**: Standardized `POST /api/v1/jarvis/devices/register` mapping physical Android and Windows nodes to specific user identities without exposing private hardware secrets.
* **Zero-Harm Action Preview**: `POST /api/v1/jarvis/actions/preview` guarantees that side-effecting actions require explicit client confirmation before being routed to automation executors.

---

## 5. Client Platforms

```mermaid
graph LR
    subgraph WindowsClient ["Windows Desktop App"]
        D_UI["Flutter Win32 GUI"]
        D_WS["AutomationDispatchClient"]
        D_TTS["Native Flutter TTS Plugin"]
        D_UI --- D_WS
        D_UI --- D_TTS
    end

    subgraph AndroidClient ["Mobile Android App"]
        M_UI["Flutter Android GUI"]
        M_VOICE["Speech-to-Text & Voice Loop"]
        M_API["JarvisApiClient"]
        M_UI --- M_VOICE
        M_UI --- M_API
    end

    subgraph WebClient ["Web App (Angular 19)"]
        W_DASH["Institutional Dashboard"]
        W_AUTO["Automation Management (/automation)"]
        W_INTEL["Market Intelligence Explorer"]
    end
```

1. **Desktop Client ([desktop/app](file:///c:/Users/LAKSHMI%20NIVAS%20REDDY/Documents/ASTRA/desktop/app))**:
   * Packaged native Windows build (`astra_desktop.exe`) with integrated C++ runner and flutter plugin registrants.
   * Background WebSocket receiver ([automation_dispatch_client.dart](file:///c:/Users/LAKSHMI%20NIVAS%20REDDY/Documents/ASTRA/desktop/app/lib/automation_dispatch_client.dart)) enabling continuous local task execution.
2. **Mobile Client ([mobile/app](file:///c:/Users/LAKSHMI%20NIVAS%20REDDY/Documents/ASTRA/mobile/app))**:
   * Android application providing immediate voice turn submission, session browsing, and real-time alerts.
3. **Web Client ([frontend/web](file:///c:/Users/LAKSHMI%20NIVAS%20REDDY/Documents/ASTRA/frontend/web))**:
   * High-performance Angular 19 SPA featuring Dashboard, Market, News, Portfolio, Watchlist, Calendar, Research, and Automation pages.

---

## 6. Proprietary Astra Mini LLM

Located in [ai/llm/astra_mini](file:///c:/Users/LAKSHMI%20NIVAS%20REDDY/Documents/ASTRA/ai/llm/astra_mini):
* **Custom Architecture**: Specialized transformer-based language model tailored for localized, high-speed financial and system reasoning.
* **Component Pipeline**: Custom tokenization scheme, dataset pre-processing pipelines, PyTorch training orchestrator, validation benchmarks, and low-latency inference handlers.

---

## 7. Current Project Health & Validation Record

| Component | Target Artifact | Status | Tests & Metrics |
| :--- | :--- | :--- | :--- |
| **Backend Core** | `backend/src/` | **Green** | **1,420 / 1,420 passing** (104 test suites) |
| **Market Intelligence** | `backend/src/market-intelligence` | **Green** | **1,222 / 1,222 passing** (71 test suites) |
| **Automation Subsystem**| `backend/src/automation` | **Green** | **A01–A21 matrix 100% verified** |
| **Desktop Executable** | `desktop/app/build/windows/...` | **Built** | `astra_desktop.exe` compiled cleanly with DLLs |
| **Frontend Portal** | `frontend/web/` | **Green** | **23 / 23 unit tests passing**, production build ready |
| **Database Services** | Docker Compose Stack | **Active** | Postgres, Redis, Mongo, Qdrant operational |

---

## 8. Summary of Recent Milestones

1. **Full Dependency Injection Fix in Market Intelligence**: Replaced unmanaged direct instantiation in [MarketIntelligenceOrchestrationService](file:///c:/Users/LAKSHMI%20NIVAS%20REDDY/Documents/ASTRA/backend/src/market-intelligence/orchestration/market-intelligence-orchestration.service.ts) with proper NestJS IoC lifecycle management.
2. **Desktop Automation Push Channel (B5 + B6)**: Implemented full end-to-end WebSocket task dispatch between the backend and Windows desktop client.
3. **Scenario Coverage (A01–A21)**: Covered all edge scenarios including connection drops, duplicate reports, and execution timeouts.
4. **Native Windows Compilation**: Configured CMake, Nuget, and C++ tooling to generate native Windows desktop binaries.
