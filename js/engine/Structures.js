/**
 * Core data models, scoring constants, and seed data generator for AegisResponse.
 * Pure ES6+ module with zero external dependencies.
 */

export const ZONES = [
  'Zone A - Indiranagar',
  'Zone B - Koramangala',
  'Zone C - Whitefield',
  'Zone D - Electronic City'
];

export const EMERGENCY_TYPES = ['Medical', 'Accident', 'Fire', 'Rescue', 'Patrol'];
export const SEVERITIES = ['Critical', 'High', 'Moderate', 'Low'];

export const REQUEST_STATUS = {
  PENDING: 'PENDING',
  DISPATCHED: 'DISPATCHED',
  EN_ROUTE: 'EN_ROUTE',
  RESOLVED: 'RESOLVED'
};

export const UNIT_TYPES = {
  AMBULANCE: 'AMBULANCE',
  FIRE_TRUCK: 'FIRE_TRUCK',
  RESCUE_SQUAD: 'RESCUE_SQUAD',
  PATROL: 'PATROL'
};

export const UNIT_STATUS = {
  AVAILABLE: 'AVAILABLE',
  BUSY: 'BUSY',
  MAINTENANCE: 'MAINTENANCE'
};

export const BASE_SEVERITY_SCORE = {
  Critical: 90,
  High: 70,
  Moderate: 40,
  Low: 20
};

export const TYPE_MULTIPLIER = {
  Medical: 10,
  Accident: 8,
  Fire: 7,
  Rescue: 5,
  Patrol: 4
};

/**
 * Strictly eligible unit types (in preference order) for each emergency category.
 * Unlisted unit types will NOT be dispatched (e.g., never send a Fire Truck to Medical).
 */
export const PREFERRED_UNITS = {
  Medical: [UNIT_TYPES.AMBULANCE],
  Fire: [UNIT_TYPES.FIRE_TRUCK],
  Rescue: [UNIT_TYPES.RESCUE_SQUAD],
  Patrol: [UNIT_TYPES.PATROL],
  Accident: [UNIT_TYPES.AMBULANCE, UNIT_TYPES.RESCUE_SQUAD, UNIT_TYPES.PATROL]
};

/**
 * High-risk keywords scanned by the Smart Auto-Triage listener.
 */
export const HIGH_RISK_KEYWORDS = [
  'unconscious',
  'bleeding',
  'trapped',
  'fire',
  'cardiac',
  'not breathing'
];

/**
 * Computes Dynamic Urgency Score (0-100):
 * Base Severity + Type Multiplier + Wait-Time Aging (+1 per 30s in PENDING).
 */
export function computeDynamicScore(request, now = Date.now()) {
  const base = BASE_SEVERITY_SCORE[request.severity] ?? 20;
  const multiplier = TYPE_MULTIPLIER[request.type] ?? 5;
  const elapsedMs = Math.max(0, now - request.timestamp);
  const agingBonus = request.status === REQUEST_STATUS.PENDING
    ? Math.floor(elapsedMs / 30000)
    : 0;

  return Math.min(100, base + multiplier + agingBonus);
}

/**
 * Represents an incoming emergency request ticket.
 */
export class EmergencyRequest {
  constructor({
    id,
    callerName,
    contact,
    type,
    severity,
    zone,
    description,
    timestamp = Date.now(),
    dynamicScore = null,
    status = REQUEST_STATUS.PENDING,
    assignedUnitId = null,
    dispatchedFromZone = null,
    dispatchedAt = null,
    enRouteAt = null,
    resolvedAt = null
  }) {
    this.id = id;
    this.callerName = callerName;
    this.contact = contact;
    this.type = type;
    this.severity = severity;
    this.zone = zone;
    this.description = description;
    this.timestamp = timestamp;
    this.status = status;
    this.assignedUnitId = assignedUnitId;
    this.dispatchedFromZone = dispatchedFromZone;
    this.dispatchedAt = dispatchedAt;
    this.enRouteAt = enRouteAt;
    this.resolvedAt = resolvedAt;
    this.dynamicScore = dynamicScore !== null
      ? dynamicScore
      : computeDynamicScore(this);
  }

  /**
   * Recalculates and updates dynamicScore based on current wait time.
   */
  recalculateScore(now = Date.now()) {
    this.dynamicScore = computeDynamicScore(this, now);
    return this.dynamicScore;
  }

  static fromJSON(obj) {
    return new EmergencyRequest(obj);
  }
}

/**
 * Represents a dispatchable emergency response unit.
 */
export class ResourceUnit {
  constructor({
    unitId,
    type,
    status = UNIT_STATUS.AVAILABLE,
    currentZone,
    assignedRequestId = null
  }) {
    this.unitId = unitId;
    this.type = type;
    this.status = status;
    this.currentZone = currentZone;
    this.assignedRequestId = assignedRequestId;
  }

  static fromJSON(obj) {
    return new ResourceUnit(obj);
  }
}

/**
 * Initializes the 10 available emergency response units across 4 zones,
 * with a clean, empty request state (no pre-populated demo emergencies).
 */
export function createInitialState() {
  const resources = [
    new ResourceUnit({ unitId: 'AMB-01', type: UNIT_TYPES.AMBULANCE, status: UNIT_STATUS.AVAILABLE, currentZone: ZONES[0] }),
    new ResourceUnit({ unitId: 'AMB-02', type: UNIT_TYPES.AMBULANCE, status: UNIT_STATUS.AVAILABLE, currentZone: ZONES[1] }),
    new ResourceUnit({ unitId: 'AMB-03', type: UNIT_TYPES.AMBULANCE, status: UNIT_STATUS.AVAILABLE, currentZone: ZONES[2] }),
    new ResourceUnit({ unitId: 'FIRE-01', type: UNIT_TYPES.FIRE_TRUCK, status: UNIT_STATUS.AVAILABLE, currentZone: ZONES[0] }),
    new ResourceUnit({ unitId: 'FIRE-02', type: UNIT_TYPES.FIRE_TRUCK, status: UNIT_STATUS.AVAILABLE, currentZone: ZONES[2] }),
    new ResourceUnit({ unitId: 'RSC-01', type: UNIT_TYPES.RESCUE_SQUAD, status: UNIT_STATUS.AVAILABLE, currentZone: ZONES[1] }),
    new ResourceUnit({ unitId: 'RSC-02', type: UNIT_TYPES.RESCUE_SQUAD, status: UNIT_STATUS.AVAILABLE, currentZone: ZONES[3] }),
    new ResourceUnit({ unitId: 'PTR-01', type: UNIT_TYPES.PATROL, status: UNIT_STATUS.AVAILABLE, currentZone: ZONES[0] }),
    new ResourceUnit({ unitId: 'PTR-02', type: UNIT_TYPES.PATROL, status: UNIT_STATUS.AVAILABLE, currentZone: ZONES[2] }),
    new ResourceUnit({ unitId: 'PTR-03', type: UNIT_TYPES.PATROL, status: UNIT_STATUS.AVAILABLE, currentZone: ZONES[3] })
  ];

  return {
    resources,
    pending: [],
    active: [],
    completed: []
  };
}
