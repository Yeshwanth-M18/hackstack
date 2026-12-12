#ifndef RESOURCE_MANAGER_H
#define RESOURCE_MANAGER_H

#include <stdbool.h>
#include <stddef.h>
#include "models.h"

#define MAX_UNITS 12

typedef struct {
    ResourceUnit fleet[MAX_UNITS];
    size_t count;
} ResourceManager;

void rm_init_default(ResourceManager *rm);

/**
 * Smart Dispatch Matching Algorithm:
 * Scans fleet for AVAILABLE units and picks the highest-scoring match
 * (exact unit-type match + same zone proximity bonus).
 * Returns index into rm->fleet, or -1 if no unit is available.
 */
int rm_find_best_unit(const ResourceManager *rm, const EmergencyRequest *req);

bool rm_assign_unit(ResourceManager *rm, size_t unit_idx, EmergencyRequest *req);
bool rm_release_unit(ResourceManager *rm, int unit_id);
bool rm_toggle_maintenance(ResourceManager *rm, int unit_id);
size_t rm_count_available(const ResourceManager *rm);
const ResourceUnit *rm_find_by_id(const ResourceManager *rm, int unit_id);

#endif /* RESOURCE_MANAGER_H */
