#include "priority_queue.h"
#include <stdlib.h>

static int severity_base_score(Severity sev) {
    switch (sev) {
        case SEV_CRITICAL: return 90;
        case SEV_HIGH:     return 70;
        case SEV_MODERATE: return 40;
        case SEV_LOW:      return 20;
        default:           return 20;
    }
}

static int type_weight(EmergencyType type) {
    switch (type) {
        case TYPE_MEDICAL:  return 10;
        case TYPE_ACCIDENT: return 8;
        case TYPE_FIRE:     return 7;
        case TYPE_RESCUE:   return 5;
        default:            return 5;
    }
}

int compute_dynamic_score(const EmergencyRequest *req, time_t now) {
    if (!req) return 0;
    int base = severity_base_score(req->severity);
    int weight = type_weight(req->type);
    double elapsed_sec = difftime(now, req->timestamp);
    int aging = 0;

    if (req->status == REQ_PENDING && elapsed_sec > 0.0) {
        aging = (int)(elapsed_sec / 30.0);
    }

    int total = base + weight + aging;
    return total > 100 ? 100 : total;
}

static bool has_higher_priority(const EmergencyRequest *a, const EmergencyRequest *b) {
    if (a->dynamic_score != b->dynamic_score) {
        return a->dynamic_score > b->dynamic_score;
    }
    /* FIFO tie-breaker: earlier timestamp wins */
    return a->timestamp < b->timestamp;
}

static void swap_nodes(EmergencyRequest **a, EmergencyRequest **b) {
    EmergencyRequest *tmp = *a;
    *a = *b;
    *b = tmp;
}

PriorityQueue *pq_create(size_t initial_capacity) {
    if (initial_capacity == 0) {
        initial_capacity = 16;
    }
    PriorityQueue *pq = (PriorityQueue *)malloc(sizeof(PriorityQueue));
    if (!pq) return NULL;

    pq->heap = (EmergencyRequest **)calloc(initial_capacity, sizeof(EmergencyRequest *));
    if (!pq->heap) {
        free(pq);
        return NULL;
    }
    pq->size = 0;
    pq->capacity = initial_capacity;
    return pq;
}

void pq_destroy(PriorityQueue *pq, bool free_requests) {
    if (!pq) return;
    if (free_requests) {
        for (size_t i = 0; i < pq->size; i++) {
            free(pq->heap[i]);
        }
    }
    free(pq->heap);
    free(pq);
}

void heapify_up(PriorityQueue *pq, size_t index) {
    if (!pq || index >= pq->size) return;
    while (index > 0) {
        size_t parent = (index - 1) / 2;
        if (has_higher_priority(pq->heap[index], pq->heap[parent])) {
            swap_nodes(&pq->heap[index], &pq->heap[parent]);
            index = parent;
        } else {
            break;
        }
    }
}

void heapify_down(PriorityQueue *pq, size_t index) {
    if (!pq || pq->size == 0) return;
    while (true) {
        size_t left = 2 * index + 1;
        size_t right = 2 * index + 2;
        size_t largest = index;

        if (left < pq->size && has_higher_priority(pq->heap[left], pq->heap[largest])) {
            largest = left;
        }
        if (right < pq->size && has_higher_priority(pq->heap[right], pq->heap[largest])) {
            largest = right;
        }
        if (largest != index) {
            swap_nodes(&pq->heap[index], &pq->heap[largest]);
            index = largest;
        } else {
            break;
        }
    }
}

bool pq_insert(PriorityQueue *pq, EmergencyRequest *req) {
    if (!pq || !req) return false;

    if (pq->size == pq->capacity) {
        size_t new_cap = pq->capacity * 2;
        EmergencyRequest **resized = (EmergencyRequest **)realloc(
            pq->heap, new_cap * sizeof(EmergencyRequest *)
        );
        if (!resized) return false;
        pq->heap = resized;
        pq->capacity = new_cap;
    }

    req->dynamic_score = compute_dynamic_score(req, time(NULL));
    pq->heap[pq->size] = req;
    pq->size++;
    heapify_up(pq, pq->size - 1);
    return true;
}

EmergencyRequest *pq_extract_max(PriorityQueue *pq) {
    if (!pq || pq->size == 0) return NULL;

    EmergencyRequest *root = pq->heap[0];
    pq->size--;
    if (pq->size > 0) {
        pq->heap[0] = pq->heap[pq->size];
        heapify_down(pq, 0);
    }
    return root;
}

EmergencyRequest *pq_peek(const PriorityQueue *pq) {
    if (!pq || pq->size == 0) return NULL;
    return pq->heap[0];
}

EmergencyRequest *pq_remove_by_id(PriorityQueue *pq, int id) {
    if (!pq || pq->size == 0) return NULL;

    size_t idx = pq->size;
    for (size_t i = 0; i < pq->size; i++) {
        if (pq->heap[i]->id == id) {
            idx = i;
            break;
        }
    }
    if (idx == pq->size) return NULL;

    EmergencyRequest *removed = pq->heap[idx];
    pq->size--;
    if (idx < pq->size) {
        pq->heap[idx] = pq->heap[pq->size];
        if (idx > 0 && has_higher_priority(pq->heap[idx], pq->heap[(idx - 1) / 2])) {
            heapify_up(pq, idx);
        } else {
            heapify_down(pq, idx);
        }
    }
    return removed;
}

void pq_rebuild(PriorityQueue *pq, time_t now) {
    if (!pq || pq->size == 0) return;

    for (size_t i = 0; i < pq->size; i++) {
        pq->heap[i]->dynamic_score = compute_dynamic_score(pq->heap[i], now);
    }

    if (pq->size < 2) return;
    for (size_t i = pq->size / 2; i-- > 0;) {
        heapify_down(pq, i);
    }
}
