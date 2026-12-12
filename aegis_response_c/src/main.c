#include <ctype.h>
#include <stdbool.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>

#include "models.h"
#include "priority_queue.h"
#include "linked_list.h"
#include "resource_manager.h"
#include "ring_buffer.h"
#include "ui.h"

#define SEED_CSV_PATH "data/seed_data.csv"

typedef struct {
    PriorityQueue *pq;
    EmergencyList *active;
    EmergencyList *completed;
    ResourceManager rm;
    RingBuffer rb;
    int next_id;
} AegisEngine;

static void trim_newline(char *s) {
    if (!s) return;
    size_t len = strlen(s);
    while (len > 0 && (s[len - 1] == '\n' || s[len - 1] == '\r')) {
        s[--len] = '\0';
    }
}

static void read_line(const char *prompt, char *buf, size_t size) {
    if (prompt) printf("%s", prompt);
    if (!fgets(buf, (int)size, stdin)) {
        buf[0] = '\0';
        return;
    }
    trim_newline(buf);
}

static int read_int_range(const char *prompt, int min_val, int max_val) {
    char buf[64];
    while (true) {
        read_line(prompt, buf, sizeof(buf));
        if (buf[0] == '\0') return -1;
        char *endptr = NULL;
        long val = strtol(buf, &endptr, 10);
        if (endptr != buf && *endptr == '\0' && val >= min_val && val <= max_val) {
            return (int)val;
        }
        printf(ANSI_RED "  Invalid input. Enter a number between %d and %d.\n" ANSI_RESET,
               min_val, max_val);
    }
}

static void wait_for_enter(void) {
    char dummy[16];
    printf(ANSI_DIM "\nPress [Enter] to return to dashboard..." ANSI_RESET);
    fgets(dummy, sizeof(dummy), stdin);
}

/* Portable C11 case-insensitive substring search */
static bool icontains(const char *haystack, const char *needle) {
    if (!haystack || !needle || !*needle) return false;
    size_t n_len = strlen(needle);
    for (size_t i = 0; haystack[i] != '\0'; i++) {
        size_t j = 0;
        while (j < n_len && haystack[i + j] != '\0' &&
               tolower((unsigned char)haystack[i + j]) == tolower((unsigned char)needle[j])) {
            j++;
        }
        if (j == n_len) return true;
    }
    return false;
}

static const char *check_auto_triage(const char *description) {
    static const char *keywords[] = {
        "unconscious", "bleeding", "trapped", "fire", "cardiac", "not breathing"
    };
    size_t count = sizeof(keywords) / sizeof(keywords[0]);
    for (size_t i = 0; i < count; i++) {
        if (icontains(description, keywords[i])) {
            return keywords[i];
        }
    }
    return NULL;
}

static EmergencyRequest *create_request(
    int id,
    const char *caller,
    const char *contact,
    EmergencyType type,
    Severity sev,
    int zone_id,
    const char *desc,
    time_t timestamp,
    RequestStatus status,
    int assigned_unit_id
) {
    EmergencyRequest *req = (EmergencyRequest *)calloc(1, sizeof(EmergencyRequest));
    if (!req) return NULL;

    req->id = id;
    snprintf(req->caller_name, sizeof(req->caller_name), "%s", caller);
    snprintf(req->contact, sizeof(req->contact), "%s", contact);
    req->type = type;
    req->severity = sev;
    req->zone_id = (zone_id >= 1 && zone_id <= 4) ? zone_id : 1;
    snprintf(req->description, sizeof(req->description), "%s", desc);
    req->timestamp = timestamp;
    req->status = status;
    req->assigned_unit_id = assigned_unit_id;
    req->dispatched_at = (status != REQ_PENDING) ? timestamp + 60 : 0;
    req->resolved_at = (status == REQ_RESOLVED) ? timestamp + 420 : 0;
    req->dynamic_score = compute_dynamic_score(req, time(NULL));
    return req;
}

static void load_builtin_seed(AegisEngine *eng) {
    time_t now = time(NULL);
    pq_insert(eng->pq, create_request(1044, "Ananya Sharma", "+91-98450-11223", TYPE_MEDICAL, SEV_CRITICAL, 1, "Suspected cardiac arrest, not breathing normally.", now - 45, REQ_PENDING, -1));
    pq_insert(eng->pq, create_request(1045, "Vikram Nair",   "+91-99001-44556", TYPE_ACCIDENT, SEV_HIGH,    2, "Two-wheeler collision, severe leg bleeding.", now - 150, REQ_PENDING, -1));
    pq_insert(eng->pq, create_request(1046, "Rohan Kulkarni","+91-97412-88990", TYPE_FIRE,     SEV_MODERATE,3, "Transformer sparking with light smoke.", now - 210, REQ_PENDING, -1));
    pq_insert(eng->pq, create_request(1047, "Meera Iyer",    "+91-98804-33210", TYPE_RESCUE,   SEV_LOW,     4, "Stuck elevator, 2 occupants calm.", now - 300, REQ_PENDING, -1));
    eng->next_id = 1048;
    rb_push(&eng->rb, "Loaded built-in seed data (4 pending emergencies).");
}

static void load_seed_csv(AegisEngine *eng, const char *path) {
    FILE *fp = fopen(path, "r");
    if (!fp) {
        load_builtin_seed(eng);
        return;
    }

    char line[512];
    int max_id = 1047;
    int loaded = 0;
    time_t now = time(NULL);

    while (fgets(line, sizeof(line), fp)) {
        trim_newline(line);
        if (line[0] == '\0' || line[0] == '#') continue;
        if (strncmp(line, "id,", 3) == 0) continue; /* Skip CSV header */

        char *cols[9] = {NULL};
        int col = 0;
        char *p = line;
        cols[col++] = p;
        while (*p && col < 9) {
            if (*p == ',') {
                *p = '\0';
                cols[col++] = p + 1;
            }
            p++;
        }
        if (col < 9) continue;

        int id = atoi(cols[0]);
        int type_i = atoi(cols[3]);
        int sev_i = atoi(cols[4]);
        int zone_i = atoi(cols[5]);
        int age_sec = atoi(cols[6]);
        int status_i = atoi(cols[7]);

        EmergencyRequest *req = create_request(
            id,
            cols[1],
            cols[2],
            (EmergencyType)type_i,
            (Severity)sev_i,
            zone_i,
            cols[8],
            now - age_sec,
            (RequestStatus)status_i,
            -1
        );
        if (!req) continue;

        if (req->status == REQ_PENDING) {
            pq_insert(eng->pq, req);
        } else if (req->status == REQ_DISPATCHED || req->status == REQ_EN_ROUTE) {
            int best_idx = rm_find_best_unit(&eng->rm, req);
            if (best_idx >= 0) {
                RequestStatus orig = req->status;
                rm_assign_unit(&eng->rm, (size_t)best_idx, req);
                req->status = orig;
            }
            list_push_back(eng->active, req);
        } else {
            req->assigned_unit_id = 1;
            list_push_back(eng->completed, req);
        }

        if (id > max_id) max_id = id;
        loaded++;
    }

    fclose(fp);
    eng->next_id = max_id + 1;
    if (loaded == 0) {
        load_builtin_seed(eng);
    } else {
        rb_push(&eng->rb, "Loaded %d records from %s.", loaded, path);
    }
}

static void save_state_csv(const AegisEngine *eng, const char *path) {
    FILE *fp = fopen(path, "w");
    if (!fp) {
        printf(ANSI_RED "  Warning: could not write %s\n" ANSI_RESET, path);
        return;
    }

    time_t now = time(NULL);
    fprintf(fp, "id,caller_name,contact,type,severity,zone_id,age_sec,status,description\n");

    for (size_t i = 0; i < eng->pq->size; i++) {
        const EmergencyRequest *r = eng->pq->heap[i];
        int age = (int)difftime(now, r->timestamp);
        fprintf(fp, "%d,%s,%s,%d,%d,%d,%d,%d,%s\n",
                r->id, r->caller_name, r->contact, (int)r->type, (int)r->severity,
                r->zone_id, age > 0 ? age : 0, (int)r->status, r->description);
    }

    const ActiveNode *curr = eng->active->head;
    while (curr) {
        const EmergencyRequest *r = curr->data;
        int age = (int)difftime(now, r->timestamp);
        fprintf(fp, "%d,%s,%s,%d,%d,%d,%d,%d,%s\n",
                r->id, r->caller_name, r->contact, (int)r->type, (int)r->severity,
                r->zone_id, age > 0 ? age : 0, (int)r->status, r->description);
        curr = curr->next;
    }

    curr = eng->completed->head;
    while (curr) {
        const EmergencyRequest *r = curr->data;
        int age = (int)difftime(now, r->timestamp);
        fprintf(fp, "%d,%s,%s,%d,%d,%d,%d,%d,%s\n",
                r->id, r->caller_name, r->contact, (int)r->type, (int)r->severity,
                r->zone_id, age > 0 ? age : 0, (int)r->status, r->description);
        curr = curr->next;
    }

    fclose(fp);
}

static void handle_register_emergency(AegisEngine *eng) {
    char caller[64], contact[32], desc[160];
    read_line("  Caller Name: ", caller, sizeof(caller));
    if (caller[0] == '\0') return;
    read_line("  Contact Phone: ", contact, sizeof(contact));
    int zone = read_int_range("  Zone (1=Indiranagar, 2=Koramangala, 3=Whitefield, 4=E-City): ", 1, 4);
    if (zone < 0) return;
    int type_i = read_int_range("  Type (0=Medical, 1=Accident, 2=Fire, 3=Rescue): ", 0, 3);
    if (type_i < 0) return;
    int sev_i = read_int_range("  Severity (0=Critical, 1=High, 2=Moderate, 3=Low): ", 0, 3);
    if (sev_i < 0) return;
    read_line("  Description: ", desc, sizeof(desc));

    const char *matched_kw = check_auto_triage(desc);
    Severity final_sev = (Severity)sev_i;
    if (matched_kw && final_sev != SEV_CRITICAL) {
        final_sev = SEV_CRITICAL;
        printf(ANSI_RED ANSI_BOLD
               "  [AUTO-TRIAGE] High-risk keyword \"%s\" detected! Severity upgraded to CRITICAL.\n"
               ANSI_RESET, matched_kw);
    }

    EmergencyRequest *req = create_request(
        eng->next_id++,
        caller,
        contact,
        (EmergencyType)type_i,
        final_sev,
        zone,
        desc,
        time(NULL),
        REQ_PENDING,
        -1
    );

    if (req && pq_insert(eng->pq, req)) {
        rb_push(&eng->rb, "Enqueued #%d (%s/%s, Score %d) in Z%d.",
                req->id, type_to_str(req->type), severity_to_str(req->severity),
                req->dynamic_score, req->zone_id);
        printf(ANSI_GREEN "  Registered #%d (Score: %d) into Max-Heap.\n" ANSI_RESET,
               req->id, req->dynamic_score);
    } else {
        free(req);
        printf(ANSI_RED "  Failed to enqueue request.\n" ANSI_RESET);
    }
    wait_for_enter();
}

static void handle_auto_dispatch(AegisEngine *eng) {
    EmergencyRequest *top = pq_peek(eng->pq);
    if (!top) {
        printf(ANSI_YELLOW "  Priority Queue is empty.\n" ANSI_RESET);
        wait_for_enter();
        return;
    }

    int unit_idx = rm_find_best_unit(&eng->rm, top);
    if (unit_idx < 0) {
        rb_push(&eng->rb, "Dispatch blocked: no AVAILABLE units for #%d.", top->id);
        printf(ANSI_RED "  No AVAILABLE units! Resolve a mission or clear maintenance.\n" ANSI_RESET);
        wait_for_enter();
        return;
    }

    EmergencyRequest *req = pq_extract_max(eng->pq);
    rm_assign_unit(&eng->rm, (size_t)unit_idx, req);
    list_push_back(eng->active, req);

    rb_push(&eng->rb, "Dispatched %s -> #%d (%s, Z%d).",
            eng->rm.fleet[unit_idx].code, req->id, type_to_str(req->type), req->zone_id);
    printf(ANSI_GREEN "  Dispatched %s to #%d (%s).\n" ANSI_RESET,
           eng->rm.fleet[unit_idx].code, req->id, zone_to_str(req->zone_id));
    wait_for_enter();
}

static void handle_active_mission(AegisEngine *eng) {
    if (eng->active->count == 0) {
        printf(ANSI_YELLOW "  No active missions to update.\n" ANSI_RESET);
        wait_for_enter();
        return;
    }

    int id = read_int_range("  Enter Active Request ID (e.g. 1042): ", 1, 999999);
    if (id < 0) return;

    ActiveNode *node = list_find_by_id(eng->active, id);
    if (!node) {
        printf(ANSI_RED "  Active request #%d not found.\n" ANSI_RESET, id);
        wait_for_enter();
        return;
    }

    int action = read_int_range("  Action (1=Mark EN_ROUTE, 2=Mark RESOLVED): ", 1, 2);
    if (action == 1) {
        node->data->status = REQ_EN_ROUTE;
        rb_push(&eng->rb, "Request #%d status -> EN_ROUTE.", id);
        printf(ANSI_BLUE "  #%d updated to EN_ROUTE.\n" ANSI_RESET, id);
    } else if (action == 2) {
        EmergencyRequest *req = list_remove_node(eng->active, node);
        req->status = REQ_RESOLVED;
        req->resolved_at = time(NULL);
        rm_release_unit(&eng->rm, req->assigned_unit_id);
        list_push_back(eng->completed, req);
        rb_push(&eng->rb, "Resolved #%d; Unit ID %d returned to AVAILABLE.",
                req->id, req->assigned_unit_id);
        printf(ANSI_GREEN "  #%d RESOLVED in %ds. Unit released.\n" ANSI_RESET,
               req->id, (int)difftime(req->resolved_at, req->timestamp));
    }
    wait_for_enter();
}

static void handle_toggle_maintenance(AegisEngine *eng) {
    int uid = read_int_range("  Enter Unit ID [1-10] to toggle AVAILABLE/MAINTENANCE: ", 1, 10);
    if (uid < 0) return;

    if (rm_toggle_maintenance(&eng->rm, uid)) {
        const ResourceUnit *u = rm_find_by_id(&eng->rm, uid);
        rb_push(&eng->rb, "Unit %s status -> %s.", u->code, unit_status_to_str(u->status));
        printf(ANSI_GREEN "  Unit %s is now %s.\n" ANSI_RESET, u->code, unit_status_to_str(u->status));
    } else {
        printf(ANSI_RED "  Cannot toggle unit %d (unit is BUSY or invalid).\n" ANSI_RESET, uid);
    }
    wait_for_enter();
}

static void handle_simulate_surge(AegisEngine *eng) {
    time_t now = time(NULL);
    EmergencyRequest *batch[5] = {
        create_request(eng->next_id++, "Neha Verma",     "+91-98451-22334", TYPE_RESCUE,   SEV_MODERATE, 4, "Basement parking flood; 2 stranded.", now, REQ_PENDING, -1),
        create_request(eng->next_id++, "Suresh Babu",    "+91-99002-66778", TYPE_ACCIDENT, SEV_CRITICAL, 2, "Multi-car pileup; 2 passengers trapped.", now, REQ_PENDING, -1),
        create_request(eng->next_id++, "Kavita Hegde",   "+91-98860-55119", TYPE_FIRE,     SEV_HIGH,     1, "Warehouse flames on ground floor.", now, REQ_PENDING, -1),
        create_request(eng->next_id++, "Deepak Joshi",   "+91-97400-33991", TYPE_MEDICAL,  SEV_CRITICAL, 3, "Cardiac arrest at Metro concourse.", now, REQ_PENDING, -1),
        create_request(eng->next_id++, "Lakshmi N.",     "+91-98442-77005", TYPE_RESCUE,   SEV_LOW,      1, "Sprained ankle near park trail.", now, REQ_PENDING, -1)
    };

    int inserted = 0;
    for (int i = 0; i < 5; i++) {
        if (batch[i] && pq_insert(eng->pq, batch[i])) {
            inserted++;
        } else {
            free(batch[i]);
        }
    }
    rb_push(&eng->rb, "SURGE: Injected %d emergencies; Max-Heap reordered.", inserted);
    printf(ANSI_YELLOW "  Surge injected (%d emergencies). Max-Heap root updated.\n" ANSI_RESET, inserted);
    wait_for_enter();
}

int main(void) {
    ui_init_terminal();

    AegisEngine eng;
    eng.pq = pq_create(16);
    eng.active = list_create();
    eng.completed = list_create();
    if (!eng.pq || !eng.active || !eng.completed) {
        fprintf(stderr, "Fatal: memory allocation failed during startup.\n");
        pq_destroy(eng.pq, true);
        list_destroy(eng.active, true);
        list_destroy(eng.completed, true);
        return EXIT_FAILURE;
    }

    rm_init_default(&eng.rm);
    rb_init(&eng.rb);
    load_seed_csv(&eng, SEED_CSV_PATH);

    bool running = true;
    while (running) {
        pq_rebuild(eng.pq, time(NULL));
        ui_clear_screen();
        ui_render_dashboard(eng.pq, eng.active, eng.completed, &eng.rm, &eng.rb);
        ui_print_menu();

        int choice = read_int_range("", 1, 8);
        switch (choice) {
            case 1: handle_register_emergency(&eng); break;
            case 2: handle_auto_dispatch(&eng); break;
            case 3: handle_active_mission(&eng); break;
            case 4: handle_toggle_maintenance(&eng); break;
            case 5: handle_simulate_surge(&eng); break;
            case 6:
                pq_rebuild(eng.pq, time(NULL));
                rb_push(&eng.rb, "Manual refresh & aging recalculation completed.");
                break;
            case 7:
                ui_render_heap_array(eng.pq);
                ui_render_completed_history(eng.completed);
                wait_for_enter();
                break;
            case 8:
                save_state_csv(&eng, SEED_CSV_PATH);
                running = false;
                break;
            default:
                break;
        }
    }

    /* Cleanly free all dynamically allocated memory */
    pq_destroy(eng.pq, true);
    list_destroy(eng.active, true);
    list_destroy(eng.completed, true);

    printf(ANSI_GREEN "State saved to %s. All memory freed. Goodbye.\n" ANSI_RESET, SEED_CSV_PATH);
    return EXIT_SUCCESS;
}
