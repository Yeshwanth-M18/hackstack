#ifndef MODELS_H
#define MODELS_H

#include <time.h>

typedef enum {
    SEV_CRITICAL = 0,
    SEV_HIGH,
    SEV_MODERATE,
    SEV_LOW
} Severity;

typedef enum {
    TYPE_MEDICAL = 0,
    TYPE_ACCIDENT,
    TYPE_FIRE,
    TYPE_RESCUE
} EmergencyType;

typedef enum {
    REQ_PENDING = 0,
    REQ_DISPATCHED,
    REQ_EN_ROUTE,
    REQ_RESOLVED
} RequestStatus;

typedef enum {
    UNIT_AMBULANCE = 0,
    UNIT_FIRE_TRUCK,
    UNIT_RESCUE_SQUAD,
    UNIT_PATROL
} UnitType;

typedef enum {
    UNIT_AVAILABLE = 0,
    UNIT_BUSY,
    UNIT_MAINTENANCE
} UnitStatus;

typedef struct {
    int id;
    char caller_name[64];
    char contact[32];
    EmergencyType type;
    Severity severity;
    int zone_id; /* 1..4 */
    char description[160];
    time_t timestamp;
    time_t dispatched_at;
    time_t resolved_at;
    int dynamic_score; /* 0..100 */
    RequestStatus status;
    int assigned_unit_id; /* -1 if unassigned */
} EmergencyRequest;

typedef struct {
    int unit_id;
    char code[16];
    UnitType type;
    UnitStatus status;
    int zone_id; /* 1..4 */
    int assigned_req_id; /* -1 if idle */
} ResourceUnit;

/* Enum-to-string conversion helpers */
const char *severity_to_str(Severity sev);
const char *type_to_str(EmergencyType type);
const char *req_status_to_str(RequestStatus status);
const char *unit_type_to_str(UnitType type);
const char *unit_status_to_str(UnitStatus status);
const char *zone_to_str(int zone_id);

#endif /* MODELS_H */
