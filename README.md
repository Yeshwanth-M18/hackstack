# AegisResponse — Emergency Help & Resource Dispatch System (PS21)

**AegisResponse** is a zero-dependency Emergency Help Management System built with **pure HTML5, CSS3, and Vanilla JavaScript (ES6+ Modules)**—alongside a companion **Standard C11** terminal implementation in [`aegis_response_c/`](./aegis_response_c/).

It manages incoming emergency requests (`Medical`, `Accident`, `Fire`, `Rescue`, `Patrol`), prioritizes them dynamically using a **Binary Max-Heap Priority Queue** with **Wait-Time Aging**, and dispatches eligible response units based on **vehicle-type eligibility** and **zone proximity**.

---

## Core Data Structures & Algorithms

| Data Structure / Algorithm | Purpose | Complexity | Implementation |
| :--- | :--- | :--- | :--- |
| **Binary Max-Heap** | Orders pending requests by Dynamic Urgency Score (no `Array.sort()`) | `enqueue` / `dequeue`: $O(\log n)$, `peek`: $O(1)$, `updatePriorities`: $O(n)$ | [`js/engine/PriorityQueue.js`](./js/engine/PriorityQueue.js) |
| **Dynamic Urgency + Aging** | Base Severity + Type Weight + `+1` pt per 30s in `PENDING` (capped at 100) | $O(1)$ per request | [`js/engine/Structures.js`](./js/engine/Structures.js) |
| **Circular Ring Buffer** | Fixed-capacity (50) audit log with `head` / `tail` pointers | `push`: $O(1)$ | [`js/engine/AuditLogBuffer.js`](./js/engine/AuditLogBuffer.js) |
| **Fleet Array & Greedy Matcher** | Filters strictly to eligible vehicle types and scores same-zone proximity (`+100`) | $O(m)$ fleet scan | [`js/app.js`](./js/app.js) |
| **Doubly Linked List** *(C11)* | Manages active missions for out-of-order resolution | `list_remove_node`: $O(1)$ | [`aegis_response_c/src/linked_list.c`](./aegis_response_c/src/linked_list.c) |

---

## Key Features (Web Dashboard)

- **Dedicated Multi-Page Workspace (`#/overview`, `#/register`, `#/queue`, `#/active`, `#/history`, `#/fleet`, `#/internals`):** Clean sidebar navigation with live request/unit badges.
- **Smart Auto-Triage:** Real-time keyword listener scans incident descriptions for high-risk terms (`unconscious`, `bleeding`, `trapped`, `fire`, `cardiac`, `not breathing`) and auto-escalates urgency to `Critical`.
- **Type-Strict & Cross-Zone Dispatch:**
  - `Medical` → `AMBULANCE` only
  - `Fire` → `FIRE_TRUCK` only
  - `Rescue` → `RESCUE_SQUAD` only
  - `Patrol` → `PATROL` only
  - `Accident` → `AMBULANCE`, `RESCUE_SQUAD`, or `PATROL`
  - Pulls matching units from neighboring zones when local units are busy (displaying origin, e.g., `Zone A - Indiranagar (Whitefield)`), or holds requests in `WAITING` if all matching units are busy.
- **Response Fleet Management:** Color-coded cards per vehicle type, live category filters, add new vehicles, delete idle vehicles, and toggle `AVAILABLE` ↔ `MAINTENANCE`.
- **5 Built-in UI Themes:** `Dark`, `White`, `Ocean`, `Warm Sand`, and `High Contrast` (persisted in `localStorage`).
- **System Internals Page:** Live visualization of the internal Max-Heap array (`Index [0] Root`, parent/child indices) and Circular Ring Buffer logs.

---

## Project Structure

```text
├── index.html                  # Multi-page semantic dashboard layout
├── css/
│   └── styles.css              # Multi-theme CSS variables & responsive layout
├── js/
│   ├── app.js                  # Hash router, dispatch engine, localStorage & DOM controller
│   └── engine/
│       ├── PriorityQueue.js    # Binary Max-Heap implementation
│       ├── Structures.js       # EmergencyRequest, ResourceUnit, scoring & initial fleet
│       └── AuditLogBuffer.js   # Capacity-50 Circular Ring Buffer
└── aegis_response_c/           # Companion Standard C11 terminal engine
    ├── Makefile
    ├── include/                # models.h, priority_queue.h, linked_list.h, resource_manager.h, ring_buffer.h, ui.h
    ├── src/                    # C11 implementations
    └── data/seed_data.csv
```

---

## Running Locally

### 1. Web Application (ES6 Modules)
Serve the root folder over HTTP (required for `<script type="module">`):

```bash
npx serve .
```
Or open `index.html` with **VS Code Live Server**.

### 2. C11 Terminal Engine
```bash
cd aegis_response_c
make
./aegis_response      # or aegis_response.exe on Windows
```
