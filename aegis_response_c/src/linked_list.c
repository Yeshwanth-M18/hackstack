#include "linked_list.h"
#include <stdlib.h>

EmergencyList *list_create(void) {
    EmergencyList *list = (EmergencyList *)malloc(sizeof(EmergencyList));
    if (!list) return NULL;
    list->head = NULL;
    list->tail = NULL;
    list->count = 0;
    return list;
}

void list_destroy(EmergencyList *list, bool free_requests) {
    if (!list) return;
    ActiveNode *curr = list->head;
    while (curr) {
        ActiveNode *next = curr->next;
        if (free_requests) {
            free(curr->data);
        }
        free(curr);
        curr = next;
    }
    free(list);
}

ActiveNode *list_push_back(EmergencyList *list, EmergencyRequest *req) {
    if (!list || !req) return NULL;

    ActiveNode *node = (ActiveNode *)malloc(sizeof(ActiveNode));
    if (!node) return NULL;

    node->data = req;
    node->prev = list->tail;
    node->next = NULL;

    if (list->tail) {
        list->tail->next = node;
    } else {
        list->head = node;
    }
    list->tail = node;
    list->count++;
    return node;
}

ActiveNode *list_find_by_id(const EmergencyList *list, int id) {
    if (!list) return NULL;
    ActiveNode *curr = list->head;
    while (curr) {
        if (curr->data && curr->data->id == id) {
            return curr;
        }
        curr = curr->next;
    }
    return NULL;
}

EmergencyRequest *list_remove_node(EmergencyList *list, ActiveNode *node) {
    if (!list || !node) return NULL;

    if (node->prev) {
        node->prev->next = node->next;
    } else {
        list->head = node->next;
    }

    if (node->next) {
        node->next->prev = node->prev;
    } else {
        list->tail = node->prev;
    }

    EmergencyRequest *req = node->data;
    free(node);
    if (list->count > 0) {
        list->count--;
    }
    return req;
}

EmergencyRequest *list_remove_by_id(EmergencyList *list, int id) {
    ActiveNode *target = list_find_by_id(list, id);
    if (!target) return NULL;
    return list_remove_node(list, target);
}
