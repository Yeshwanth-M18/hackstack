#ifndef PRIORITY_QUEUE_H
#define PRIORITY_QUEUE_H

#include <stdbool.h>
#include <stddef.h>
#include <time.h>
#include "models.h"

typedef struct {
    EmergencyRequest **heap;
    size_t size;
    size_t capacity;
} PriorityQueue;

/**
 * Computes Dynamic Urgency Score (0-100):
 * Base Severity + Incident Type Weight + Starvation Aging (+1 per 30s).
 */
int compute_dynamic_score(const EmergencyRequest *req, time_t now);

PriorityQueue *pq_create(size_t initial_capacity);
void pq_destroy(PriorityQueue *pq, bool free_requests);

bool pq_insert(PriorityQueue *pq, EmergencyRequest *req);
EmergencyRequest *pq_extract_max(PriorityQueue *pq);
EmergencyRequest *pq_peek(const PriorityQueue *pq);
EmergencyRequest *pq_remove_by_id(PriorityQueue *pq, int id);

void heapify_up(PriorityQueue *pq, size_t index);
void heapify_down(PriorityQueue *pq, size_t index);

/**
 * Recomputes dynamic scores for all queued items and restores the Max-Heap
 * in O(n) time using bottom-up Floyd's heapify.
 */
void pq_rebuild(PriorityQueue *pq, time_t now);

#endif /* PRIORITY_QUEUE_H */
