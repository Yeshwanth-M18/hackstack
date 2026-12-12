#include "ui.h"
#include <stdio.h>
#include <time.h>

#ifdef _WIN32
#include <windows.h>
#ifndef ENABLE_VIRTUAL_TERMINAL_PROCESSING
#define ENABLE_VIRTUAL_TERMINAL_PROCESSING 0x0004
#endif
#endif

const char *severity_to_str(Severity sev) {
    switch (sev) {
        case SEV_CRITICAL: return "CRITICAL";
        case SEV_HIGH:     return "HIGH";
        case SEV_MODERATE: return "MODERATE";
        case SEV_LOW:      return "LOW";
        default:           return "UNKNOWN";
    }
}

const char *type_to_str(EmergencyType type) {
    switch (type) {
        case TYPE_MEDICAL:  return "MEDICAL";
        case TYPE_ACCIDENT: return "ACCIDENT";
        case TYPE_FIRE:     return "FIRE";
        case TYPE_RESCUE:   return "RESCUE";
        default:            return "UNKNOWN";
    }
}

const char *req_status_to_str(RequestStatus status) {
    switch (status) {
        case REQ_PENDING:    return "PENDING";
        case REQ_DISPATCHED: return "DISPATCHED";
        case REQ_EN_ROUTE:   return "EN_ROUTE";
        case REQ_RESOLVED:   return "RESOLVED";
        default:             return "UNKNOWN";
    }
}

const char *unit_type_to_str(UnitType type) {
    switch (type) {
        case UNIT_AMBULANCE:    return "AMBULANCE";
        case UNIT_FIRE_TRUCK:   return "FIRE_TRUCK";
        case UNIT_RESCUE_SQUAD: return "RESCUE_SQUAD";
        case UNIT_PATROL:       return "PATROL";
        default:                return "UNKNOWN";
    }
}

const char *unit_status_to_str(UnitStatus status) {
    switch (status) {
        case UNIT_AVAILABLE:   return "AVAILABLE";
        case UNIT_BUSY:        return "BUSY";
        case UNIT_MAINTENANCE: return "MAINTENANCE";
        default:               return "UNKNOWN";
    }
}

const char *zone_to_str(int zone_id) {
    switch (zone_id) {
        case 1:  return "Zone 1 - Indiranagar";
        case 2:  return "Zone 2 - Koramangala";
        case 3:  return "Zone 3 - Whitefield";
        case 4:  return "Zone 4 - Electronic City";
        default: return "Zone Unknown";
    }
}

static const char *severity_color(Severity sev) {
    switch (sev) {
        case SEV_CRITICAL: return ANSI_RED;
        case SEV_HIGH:     return ANSI_YELLOW;
        case SEV_MODERATE: return ANSI_BLUE;
        case SEV_LOW:      return ANSI_DIM;
        default:           return ANSI_RESET;
    }
}

void ui_init_terminal(void) {
#ifdef _WIN32
    HANDLE hOut = GetStdHandle(STD_OUTPUT_HANDLE);
    if (hOut != INVALID_HANDLE_VALUE) {
        DWORD dwMode = 0;
        if (GetConsoleMode(hOut, &dwMode)) {
            dwMode |= ENABLE_VIRTUAL_TERMINAL_PROCESSING;
            SetConsoleMode(hOut, dwMode);
        }
    }
#endif
}

void ui_clear_screen(void) {
    printf("\x1b[2J\x1b[H");
}

void ui_render_dashboard(
    const PriorityQueue *pq,
    const EmergencyList *active,
    const EmergencyList *completed,
    const ResourceManager *rm,
    const RingBuffer *rb
) {
    time_t now = time(NULL);
    size_t avail_units = rm_count_available(rm);

    printf(ANSI_BOLD ANSI_CYAN
           "================================================================================\n"
           "  AEGISRESPONSE-C | EMERGENCY HELP & RESOURCE DISPATCH ENGINE (PS21 - C11)\n"
           "================================================================================\n"
           ANSI_RESET);

    printf("  KPIs: "
           ANSI_RED "Pending: %zu" ANSI_RESET "  |  "
           ANSI_YELLOW "Active Ops: %zu" ANSI_RESET "  |  "
           ANSI_GREEN "Available Fleet: %zu/%zu" ANSI_RESET "  |  "
           ANSI_BLUE "Resolved: %zu" ANSI_RESET "\n",
           pq ? pq->size : 0,
           active ? active->count : 0,
           avail_units,
           rm ? rm->count : 0,
           completed ? completed->count : 0);
    printf("--------------------------------------------------------------------------------\n");

    /* Top of Max-Heap */
    printf(ANSI_BOLD " [1] NEXT IN PRIORITY QUEUE (Max-Heap Root)\n" ANSI_RESET);
    EmergencyRequest *top = pq_peek(pq);
    if (!top) {
        printf(ANSI_DIM "  Queue is empty. No pending emergencies.\n" ANSI_RESET);
    } else {
        int wait_sec = (int)difftime(now, top->timestamp);
        printf("  %s[%-8s]%s ID:#%d | %-8s | Score:%s%3d%s | %s | Wait:%ds\n",
               severity_color(top->severity),
               severity_to_str(top->severity),
               ANSI_RESET,
               top->id,
               type_to_str(top->type),
               ANSI_BOLD,
               top->dynamic_score,
               ANSI_RESET,
               zone_to_str(top->zone_id),
               wait_sec > 0 ? wait_sec : 0);
        printf("  Caller: %s (%s) -> \"%s\"\n", top->caller_name, top->contact, top->description);
    }

    printf("--------------------------------------------------------------------------------\n");
    printf(ANSI_BOLD " [2] ACTIVE OPERATIONS (Doubly Linked List: %zu)\n" ANSI_RESET,
           active ? active->count : 0);
    if (!active || active->count == 0) {
        printf(ANSI_DIM "  No active missions.\n" ANSI_RESET);
    } else {
        const ActiveNode *curr = active->head;
        while (curr) {
            const EmergencyRequest *r = curr->data;
            const ResourceUnit *u = rm_find_by_id(rm, r->assigned_unit_id);
            printf("  ID:#%d | %-8s | %s%-10s%s | Unit: %-7s | %s\n",
                   r->id,
                   type_to_str(r->type),
                   ANSI_YELLOW,
                   req_status_to_str(r->status),
                   ANSI_RESET,
                   u ? u->code : "N/A",
                   zone_to_str(r->zone_id));
            curr = curr->next;
        }
    }

    printf("--------------------------------------------------------------------------------\n");
    printf(ANSI_BOLD " [3] RESOURCE FLEET MATRIX (%zu Units)\n" ANSI_RESET, rm ? rm->count : 0);
    if (rm) {
        for (size_t i = 0; i < rm->count; i++) {
            const ResourceUnit *u = &rm->fleet[i];
            const char *st_col = (u->status == UNIT_AVAILABLE) ? ANSI_GREEN
                               : (u->status == UNIT_BUSY)      ? ANSI_YELLOW
                                                               : ANSI_DIM;
            printf("  [%2d] %-7s %-12s %s%-11s%s Z%d",
                   u->unit_id,
                   u->code,
                   unit_type_to_str(u->type),
                   st_col,
                   unit_status_to_str(u->status),
                   ANSI_RESET,
                   u->zone_id);
            if (i % 2 == 1 || i + 1 == rm->count) {
                printf("\n");
            } else {
                printf("   | ");
            }
        }
    }

    printf("--------------------------------------------------------------------------------\n");
    printf(ANSI_BOLD " [4] TELEMETRY LOGS (Circular Ring Buffer: %zu/%d, F:%zu R:%zu)\n" ANSI_RESET,
           rb ? rb->count : 0,
           RING_CAPACITY,
           rb ? rb->front : 0,
           rb ? rb->rear : 0);
    rb_print(rb);
    printf("================================================================================\n");
}

void ui_render_heap_array(const PriorityQueue *pq) {
    printf(ANSI_BOLD ANSI_CYAN "\n--- UNDER-THE-HOOD MAX-HEAP ARRAY (Size: %zu) ---\n" ANSI_RESET,
           pq ? pq->size : 0);
    if (!pq || pq->size == 0) {
        printf("  Heap array is empty [].\n");
        return;
    }

    for (size_t i = 0; i < pq->size; i++) {
        const EmergencyRequest *r = pq->heap[i];
        size_t left = 2 * i + 1;
        size_t right = 2 * i + 2;
        if (i == 0) {
            printf("  Index [0] ROOT       : #%d (%s/%s) Score=%d",
                   r->id, type_to_str(r->type), severity_to_str(r->severity), r->dynamic_score);
        } else {
            size_t parent = (i - 1) / 2;
            const char *side = (i % 2 == 1) ? "Left" : "Right";
            printf("  Index [%zu] %-5s[%zu]  : #%d (%s/%s) Score=%d",
                   i, side, parent, r->id, type_to_str(r->type), severity_to_str(r->severity), r->dynamic_score);
        }
        if (left < pq->size)  printf(" | L:[%zu]", left);
        if (right < pq->size) printf(" R:[%zu]", right);
        printf("\n");
    }
}

void ui_render_completed_history(const EmergencyList *completed) {
    printf(ANSI_BOLD ANSI_GREEN "\n--- COMPLETED OPERATIONS HISTORY (%zu) ---\n" ANSI_RESET,
           completed ? completed->count : 0);
    if (!completed || completed->count == 0) {
        printf("  No resolved records yet.\n");
        return;
    }

    const ActiveNode *curr = completed->head;
    while (curr) {
        const EmergencyRequest *r = curr->data;
        int resp_sec = (r->resolved_at > r->timestamp) ? (int)difftime(r->resolved_at, r->timestamp) : 0;
        printf("  #%d | %-8s | %-8s | %s | Unit ID:%d | Response:%ds\n",
               r->id,
               type_to_str(r->type),
               severity_to_str(r->severity),
               zone_to_str(r->zone_id),
               r->assigned_unit_id,
               resp_sec);
        curr = curr->next;
    }
}

void ui_print_menu(void) {
    printf(ANSI_BOLD "\nCOMMAND MENU:\n" ANSI_RESET);
    printf("  1. Register New Emergency (with Smart Auto-Triage)\n");
    printf("  2. Auto-Dispatch Top Priority (Max-Heap Extract + Smart Match)\n");
    printf("  3. Advance / Resolve Active Mission (O(1) List Removal)\n");
    printf("  4. Toggle Fleet Unit Maintenance\n");
    printf("  5. Simulate Surge (Inject 5 Mixed Emergencies)\n");
    printf("  6. Refresh Dashboard & Recalculate Aging (pq_rebuild)\n");
    printf("  7. Inspect Max-Heap Array & Completed History\n");
    printf("  8. Save State to CSV & Exit (Free All Memory)\n");
    printf("Select option [1-8]: ");
}
