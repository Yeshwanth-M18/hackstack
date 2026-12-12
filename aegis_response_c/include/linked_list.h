#ifndef LINKED_LIST_H
#define LINKED_LIST_H

#include <stdbool.h>
#include <stddef.h>
#include "models.h"

typedef struct ActiveNode {
    EmergencyRequest *data;
    struct ActiveNode *prev;
    struct ActiveNode *next;
} ActiveNode;

typedef struct {
    ActiveNode *head;
    ActiveNode *tail;
    size_t count;
} EmergencyList;

EmergencyList *list_create(void);
void list_destroy(EmergencyList *list, bool free_requests);

ActiveNode *list_push_back(EmergencyList *list, EmergencyRequest *req);
ActiveNode *list_find_by_id(const EmergencyList *list, int id);

/**
 * O(1) removal of a known node from the doubly linked list.
 */
EmergencyRequest *list_remove_node(EmergencyList *list, ActiveNode *node);
EmergencyRequest *list_remove_by_id(EmergencyList *list, int id);

#endif /* LINKED_LIST_H */
