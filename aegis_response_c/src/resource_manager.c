#include "resource_manager.h"
#include <stdio.h>
#include <string.h>

static void add_unit(ResourceManager *rm, int id, const char *code, UnitType type, int zone_id) {
    if (!rm || rm->count >= MAX_UNITS) return;
    ResourceUnit *u = &rm->fleet[rm->count++];
    u->unit_id = id;
    snprintf(u->code, sizeof(u->code), "%s", code);
    u->type = type;
    u->status = UNIT_AVAILABLE;
    u->zone_id = zone_id;
    u->assigned_req_id = -1;
}

void rm_init_default(ResourceManager *rm) {
    if (!rm) return;
    rm->count = 0;

    add_unit(rm, 1, "AMB-01", UNIT_AMBULANCE,    1);
    add_unit(rm, 2, "AMB-02", UNIT_AMBULANCE,    2);
    add_unit(rm, 3, "AMB-03", UNIT_AMBULANCE,    3);
    add_unit(rm, 4, "FIRE-01", UNIT_FIRE_TRUCK,  1);
    add_unit(rm, 5, "FIRE-02", UNIT_FIRE_TRUCK,  3);
    add_unit(rm, 6, "RSC-01", UNIT_RESCUE_SQUAD, 2);
    add_unit(rm, 7, "RSC-02", UNIT_RESCUE_SQUAD, 4);
    add_unit(rm, 8, "PTR-01", UNIT_PATROL,       1);
    add_unit(rm, 9, "PTR-02", UNIT_PATROL,       3);
    add_unit(rm, 10, "PTR-03", UNIT_PATROL,      4);
}

static int unit_match_score(UnitType unit_type, EmergencyType req_type) {
    switch (req_type) {
        case TYPE_MEDICAL:
            if (unit_type == UNIT_AMBULANCE) return 40;
            if (unit_type == UNIT_RESCUE_SQUAD) return 20;
            if (unit_type == UNIT_PATROL) return 10;
            return 0;
        case TYPE_ACCIDENT:
            if (unit_type == UNIT_RESCUE_SQUAD) return 40;
            if (unit_type == UNIT_AMBULANCE) return 25;
            if (unit_type == UNIT_PATROL) return 15;
            return 5;
        case TYPE_FIRE:
            if (unit_type == UNIT_FIRE_TRUCK) return 40;
            if (unit_type == UNIT_RESCUE_SQUAD) return 20;
            if (unit_type == UNIT_PATROL) return 10;
            return 0;
        case TYPE_RESCUE:
            if (unit_type == UNIT_RESCUE_SQUAD) return 40;
            if (unit_type == UNIT_PATROL) return 20;
            if (unit_type == UNIT_FIRE_TRUCK) return 10;
            return 5;
        default:
            return 0;
    }
}

int rm_find_best_unit(const ResourceManager *rm, const EmergencyRequest *req) {
    if (!rm || !req) return -1;

    int best_idx = -1;
    int best_score = -1;

    for (size_t i = 0; i < rm->count; i++) {
        const ResourceUnit *u = &rm->fleet[i];
        if (u->status != UNIT_AVAILABLE) {
            continue;
        }

        int score = unit_match_score(u->type, req->type);
        if (u->zone_id == req->zone_id) {
            score += 100; /* Proximity bonus for same zone */
        }

        if (score > best_score) {
            best_score = score;
            best_idx = (int)i;
        }
    }

    return best_idx;
}

bool rm_assign_unit(ResourceManager *rm, size_t unit_idx, EmergencyRequest *req) {
    if (!rm || !req || unit_idx >= rm->count) return false;
    ResourceUnit *u = &rm->fleet[unit_idx];
    if (u->status != UNIT_AVAILABLE) return false;

    u->status = UNIT_BUSY;
    u->assigned_req_id = req->id;
    u->zone_id = req->zone_id;

    req->assigned_unit_id = u->unit_id;
    req->status = REQ_DISPATCHED;
    req->dispatched_at = time(NULL);
    return true;
}

bool rm_release_unit(ResourceManager *rm, int unit_id) {
    if (!rm) return false;
    for (size_t i = 0; i < rm->count; i++) {
        if (rm->fleet[i].unit_id == unit_id) {
            rm->fleet[i].status = UNIT_AVAILABLE;
            rm->fleet[i].assigned_req_id = -1;
            return true;
        }
    }
    return false;
}

bool rm_toggle_maintenance(ResourceManager *rm, int unit_id) {
    if (!rm) return false;
    for (size_t i = 0; i < rm->count; i++) {
        ResourceUnit *u = &rm->fleet[i];
        if (u->unit_id == unit_id) {
            if (u->status == UNIT_BUSY) return false;
            u->status = (u->status == UNIT_AVAILABLE) ? UNIT_MAINTENANCE : UNIT_AVAILABLE;
            return true;
        }
    }
    return false;
}

size_t rm_count_available(const ResourceManager *rm) {
    if (!rm) return 0;
    size_t avail = 0;
    for (size_t i = 0; i < rm->count; i++) {
        if (rm->fleet[i].status == UNIT_AVAILABLE) {
            avail++;
        }
    }
    return avail;
}

const ResourceUnit *rm_find_by_id(const ResourceManager *rm, int unit_id) {
    if (!rm) return NULL;
    for (size_t i = 0; i < rm->count; i++) {
        if (rm->fleet[i].unit_id == unit_id) {
            return &rm->fleet[i];
        }
    }
    return NULL;
}
