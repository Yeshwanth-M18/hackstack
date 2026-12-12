import {
  ZONES,
  EMERGENCY_TYPES,
  SEVERITIES,
  REQUEST_STATUS,
  UNIT_STATUS,
  PREFERRED_UNITS,
  HIGH_RISK_KEYWORDS,
  EmergencyRequest,
  ResourceUnit,
  createInitialState
} from './engine/Structures.js';
import { PriorityQueue } from './engine/PriorityQueue.js';
import { AuditLogBuffer } from './engine/AuditLogBuffer.js';

const STORAGE_KEY = 'aegis_response_clean_v2';
const THEME_KEY = 'aegis_theme_v1';

const VEHICLE_META = {
  AMBULANCE: {
    label: 'Ambulance',
    prefix: 'AMB',
    icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 10H6"/><path d="M14 18V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v11a1 1 0 0 0 1 1h2"/><path d="M19 18h2a1 1 0 0 0 1-1v-3.28a1 1 0 0 0-.684-.948l-1.923-.641a1 1 0 0 1-.578-.502l-1.539-3.076A1 1 0 0 0 16.382 8H14"/><path d="M8 8v4"/><circle cx="17" cy="18" r="2"/><circle cx="7" cy="18" r="2"/></svg>'
  },
  FIRE_TRUCK: {
    label: 'Fire Truck',
    prefix: 'FIRE',
    icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z"/></svg>'
  },
  RESCUE_SQUAD: {
    label: 'Rescue Squad',
    prefix: 'RSC',
    icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="4"/><line x1="4.93" y1="4.93" x2="9.17" y2="9.17"/><line x1="14.83" y1="14.83" x2="19.07" y2="19.07"/><line x1="14.83" y1="9.17" x2="19.07" y2="4.93"/><line x1="4.93" y1="19.07" x2="9.17" y2="14.83"/></svg>'
  },
  PATROL: {
    label: 'Patrol Unit',
    prefix: 'PTR',
    icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>'
  }
};

/**
 * Escapes HTML special characters to prevent XSS in dynamic templates.
 */
function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Formats duration in ms into a compact human-readable string (e.g. "2m 15s").
 */
function formatDuration(ms) {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  if (mins === 0) return `${secs}s`;
  return `${mins}m ${secs}s`;
}

/**
 * Formats epoch timestamp to HH:MM:SS.
 */
function formatTime(ts) {
  return new Date(ts).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit'
  });
}

class AegisController {
  constructor() {
    this.heap = new PriorityQueue();
    this.auditLog = new AuditLogBuffer(50);
    /** @type {ResourceUnit[]} */
    this.resources = [];
    /** @type {EmergencyRequest[]} */
    this.active = [];
    /** @type {EmergencyRequest[]} */
    this.completed = [];
    this.nextIdNum = 1001;
    this.fleetFilter = 'ALL';

    this.cacheDom();
    this.initTheme();
    this.populateFormSelects();
    this.bindEvents();
    this.loadState();
    this.renderAll();
    this.handleRoute();
    this.startAgingTicker();
  }

  cacheDom() {
    this.dom = {
      kpiActiveEmergencies: document.getElementById('kpiActiveEmergencies'),
      kpiAvailableUnits: document.getElementById('kpiAvailableUnits'),
      kpiAvgDispatchTime: document.getElementById('kpiAvgDispatchTime'),
      kpiResolvedToday: document.getElementById('kpiResolvedToday'),

      btnClearAll: document.getElementById('btnClearAll'),
      btnAutoDispatch: document.getElementById('btnAutoDispatch'),
      themeSelect: document.getElementById('themeSelect'),

      intakeForm: document.getElementById('intakeForm'),
      callerName: document.getElementById('callerName'),
      callerPhone: document.getElementById('callerPhone'),
      zoneSelect: document.getElementById('zoneSelect'),
      typeSelect: document.getElementById('typeSelect'),
      severitySelect: document.getElementById('severitySelect'),
      descriptionInput: document.getElementById('descriptionInput'),
      autoTriageAlert: document.getElementById('autoTriageAlert'),
      triageKeywordsText: document.getElementById('triageKeywordsText'),

      navLinks: document.querySelectorAll('.nav-link[data-page]'),
      pageViews: document.querySelectorAll('.page-view'),
      countPending: document.getElementById('countPending'),
      countActive: document.getElementById('countActive'),
      countCompleted: document.getElementById('countCompleted'),
      navFleetBadge: document.getElementById('navFleetBadge'),
      overviewNextUp: document.getElementById('overviewNextUp'),

      pendingQueueList: document.getElementById('pendingQueueList'),
      activeOpsList: document.getElementById('activeOpsList'),
      completedTableBody: document.getElementById('completedTableBody'),
      historySearch: document.getElementById('historySearch'),
      historyTypeFilter: document.getElementById('historyTypeFilter'),

      fleetGrid: document.getElementById('fleetGrid'),
      fleetSummaryMeta: document.getElementById('fleetSummaryMeta'),
      fleetFilterBar: document.getElementById('fleetFilterBar'),
      addVehicleForm: document.getElementById('addVehicleForm'),
      newUnitId: document.getElementById('newUnitId'),
      newUnitType: document.getElementById('newUnitType'),
      newUnitZone: document.getElementById('newUnitZone'),
      heapVisualizerList: document.getElementById('heapVisualizerList'),
      heapSizeMeta: document.getElementById('heapSizeMeta'),
      auditLogList: document.getElementById('auditLogList'),
      ringBufferMeta: document.getElementById('ringBufferMeta'),
      toastContainer: document.getElementById('toastContainer')
    };
  }

  populateFormSelects() {
    const zoneOptions = ZONES
      .map((z) => `<option value="${escapeHtml(z)}">${escapeHtml(z)}</option>`)
      .join('');
    this.dom.zoneSelect.innerHTML = zoneOptions;
    if (this.dom.newUnitZone) {
      this.dom.newUnitZone.innerHTML = zoneOptions;
    }

    this.dom.typeSelect.innerHTML = EMERGENCY_TYPES
      .map((t) => `<option value="${escapeHtml(t)}">${escapeHtml(t)}</option>`)
      .join('');

    this.dom.severitySelect.innerHTML = SEVERITIES
      .map((s) => `<option value="${escapeHtml(s)}">${escapeHtml(s)}</option>`)
      .join('');
    this.dom.severitySelect.value = 'Moderate';
  }

  bindEvents() {
    // Smart Auto-Triage Keyword Listener
    this.dom.descriptionInput.addEventListener('input', () => this.handleAutoTriage());

    // Intake Form Submission
    this.dom.intakeForm.addEventListener('submit', (e) => {
      e.preventDefault();
      this.handleIntakeSubmit();
    });

    // Hash-based Page Navigation
    window.addEventListener('hashchange', () => this.handleRoute());

    // Overview quick dispatch button
    this.dom.overviewNextUp.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-action="dispatch"]');
      if (btn) this.dispatchSpecific(btn.dataset.id);
    });

    // Header & Dispatch Actions
    this.dom.btnAutoDispatch.addEventListener('click', () => this.autoDispatchTop());
    this.dom.btnClearAll.addEventListener('click', () => this.clearAllData());
    this.dom.themeSelect.addEventListener('change', (e) => this.applyTheme(e.target.value));

    // History Search & Filter
    this.dom.historySearch.addEventListener('input', () => this.renderCompletedHistory());
    this.dom.historyTypeFilter.addEventListener('change', () => this.renderCompletedHistory());

    // Delegated clicks for Queue, Active Ops, and Fleet Matrix
    this.dom.pendingQueueList.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-action="dispatch"]');
      if (btn) {
        this.dispatchSpecific(btn.dataset.id);
      }
    });

    this.dom.activeOpsList.addEventListener('click', (e) => {
      const stepBtn = e.target.closest('[data-action="enroute"]');
      if (stepBtn) {
        this.markEnRoute(stepBtn.dataset.id);
        return;
      }
      const resolveBtn = e.target.closest('[data-action="resolve"]');
      if (resolveBtn) {
        this.markResolved(resolveBtn.dataset.id);
      }
    });

    this.dom.fleetGrid.addEventListener('click', (e) => {
      const toggleBtn = e.target.closest('[data-action="toggle-maintenance"]');
      if (toggleBtn) {
        this.toggleUnitMaintenance(toggleBtn.dataset.unitId);
        return;
      }
      const deleteBtn = e.target.closest('[data-action="delete-unit"]');
      if (deleteBtn) {
        this.deleteVehicle(deleteBtn.dataset.unitId);
      }
    });

    this.dom.fleetFilterBar.addEventListener('click', (e) => {
      const pill = e.target.closest('[data-fleet-filter]');
      if (pill) {
        this.fleetFilter = pill.dataset.fleetFilter;
        this.renderFleetMatrix();
      }
    });

    this.dom.addVehicleForm.addEventListener('submit', (e) => {
      e.preventDefault();
      this.handleAddVehicle();
    });
  }

  initTheme() {
    const saved = localStorage.getItem(THEME_KEY) || 'dark';
    this.applyTheme(saved, false);
  }

  applyTheme(theme, persist = true) {
    const valid = ['dark', 'light', 'ocean', 'sand', 'contrast'];
    const chosen = valid.includes(theme) ? theme : 'dark';
    if (chosen === 'dark') {
      document.documentElement.removeAttribute('data-theme');
    } else {
      document.documentElement.setAttribute('data-theme', chosen);
    }
    if (this.dom.themeSelect) {
      this.dom.themeSelect.value = chosen;
    }
    if (persist) {
      localStorage.setItem(THEME_KEY, chosen);
    }
  }

  loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        this.nextIdNum = parsed.nextIdNum || 1001;
        this.resources = (parsed.resources || []).map(ResourceUnit.fromJSON);
        this.active = (parsed.active || []).map(EmergencyRequest.fromJSON);
        this.completed = (parsed.completed || []).map(EmergencyRequest.fromJSON);
        this.heap.loadFromArray((parsed.pending || []).map(EmergencyRequest.fromJSON));
        this.auditLog.loadFromArray(parsed.auditLogs || []);
        return;
      }
    } catch (err) {
      console.warn('Failed to hydrate state from localStorage, initializing clean state.', err);
    }

    this.initializeCleanState();
  }

  initializeCleanState() {
    const initial = createInitialState();
    this.nextIdNum = 1001;
    this.resources = initial.resources;
    this.active = [];
    this.completed = [];
    this.heap = new PriorityQueue();

    this.auditLog.clear();
    this.auditLog.push({
      level: 'INFO',
      event: 'READY',
      message: 'System ready with 10 available response units.'
    });
    this.saveState();
  }

  saveState() {
    const payload = {
      nextIdNum: this.nextIdNum,
      resources: this.resources,
      pending: this.heap.getHeapArray(),
      active: this.active,
      completed: this.completed,
      auditLogs: this.auditLog.toArray()
    };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
  }

  startAgingTicker() {
    // Recalculate wait-time aging every 10 seconds
    setInterval(() => {
      if (!this.heap.isEmpty()) {
        this.heap.updatePriorities(Date.now());
        this.saveState();
        this.renderPendingQueue();
        this.renderHeapVisualizer();
      }
    }, 10000);
  }

  handleAutoTriage() {
    const text = this.dom.descriptionInput.value.toLowerCase();
    const matched = HIGH_RISK_KEYWORDS.filter((kw) => text.includes(kw));

    if (matched.length > 0) {
      this.dom.triageKeywordsText.textContent = matched.map((k) => `"${k}"`).join(', ');
      this.dom.autoTriageAlert.classList.add('visible');
      if (this.dom.severitySelect.value !== 'Critical') {
        this.dom.severitySelect.value = 'Critical';
      }
    } else {
      this.dom.autoTriageAlert.classList.remove('visible');
    }
  }

  handleIntakeSubmit() {
    const callerName = this.dom.callerName.value.trim();
    const contact = this.dom.callerPhone.value.trim();
    const zone = this.dom.zoneSelect.value;
    const type = this.dom.typeSelect.value;
    const severity = this.dom.severitySelect.value;
    const description = this.dom.descriptionInput.value.trim();

    if (!callerName || !contact || !description) return;

    const req = new EmergencyRequest({
      id: `EMG-${this.nextIdNum++}`,
      callerName,
      contact,
      type,
      severity,
      zone,
      description,
      timestamp: Date.now()
    });

    this.heap.enqueue(req);
    this.auditLog.push({
      level: severity === 'Critical' ? 'ALERT' : 'INFO',
      event: 'ENQUEUE',
      message: `${req.id} (${req.type}/${req.severity}, Score ${req.dynamicScore}) queued from ${req.zone}.`
    });

    this.saveState();
    this.renderAll();
    this.navigateTo('queue');
    this.showToast(`Submitted ${req.id} (${req.severity} priority)`, 'success');

    this.dom.intakeForm.reset();
    this.dom.severitySelect.value = 'Moderate';
    this.dom.autoTriageAlert.classList.remove('visible');
  }

  /**
   * Finds the best AVAILABLE & ELIGIBLE unit for the emergency type:
   * - Filters strictly to PREFERRED_UNITS[request.type] (never sends a Fire Truck to Medical)
   * - Within eligible units, prioritizes same zone (+100) then preference rank
   * Returns null if all eligible units are busy/maintenance (request stays waiting).
   */
  findBestAvailableUnit(request) {
    const eligibleTypes = PREFERRED_UNITS[request.type] || [];
    const available = this.resources.filter(
      (u) => u.status === UNIT_STATUS.AVAILABLE && eligibleTypes.includes(u.type)
    );
    if (available.length === 0) return null;

    let bestUnit = available[0];
    let bestScore = -1;

    for (const unit of available) {
      let score = 0;
      if (unit.currentZone === request.zone) score += 100;
      const prefIdx = eligibleTypes.indexOf(unit.type);
      if (prefIdx !== -1) {
        score += (eligibleTypes.length - prefIdx) * 10;
      }
      if (score > bestScore) {
        bestScore = score;
        bestUnit = unit;
      }
    }

    return bestUnit;
  }

  getRequiredUnitLabel(emergencyType) {
    const types = PREFERRED_UNITS[emergencyType] || [];
    return types.map((t) => VEHICLE_META[t]?.label || t).join(' / ');
  }

  executeDispatch(request, unit) {
    const now = Date.now();
    const originZone = unit.currentZone;
    request.status = REQUEST_STATUS.DISPATCHED;
    request.assignedUnitId = unit.unitId;
    request.dispatchedFromZone = originZone;
    request.dispatchedAt = now;

    unit.status = UNIT_STATUS.BUSY;
    unit.assignedRequestId = request.id;
    unit.currentZone = request.zone;

    const originShort = originZone && originZone !== request.zone
      ? ` (from ${originZone.split(' - ')[1] || originZone})`
      : '';

    this.active.unshift(request);
    this.auditLog.push({
      level: 'DISPATCH',
      event: 'DISPATCH',
      message: `Dispatched ${unit.unitId} (${unit.type})${originShort} to ${request.id} at ${request.zone}.`
    });

    this.saveState();
    this.renderAll();
    this.showToast(`Dispatched ${unit.unitId} → ${request.id}`, 'success');
  }

  autoDispatchTop() {
    if (this.heap.isEmpty()) {
      this.showToast('Queue is empty.', 'warning');
      return;
    }

    const top = this.heap.peek();
    const unit = this.findBestAvailableUnit(top);
    if (!unit) {
      const needed = this.getRequiredUnitLabel(top.type);
      this.auditLog.push({
        level: 'ALERT',
        event: 'WAITING',
        message: `${top.id} waiting: no AVAILABLE ${needed} across all zones.`
      });
      this.saveState();
      this.renderAuditLog();
      this.showToast(`Waiting: no available ${needed} for ${top.id}.`, 'warning');
      return;
    }

    const dequeued = this.heap.dequeue();
    this.executeDispatch(dequeued, unit);
  }

  dispatchSpecific(id) {
    const target = this.heap.heap.find((item) => item.id === id);
    if (!target) return;

    const unit = this.findBestAvailableUnit(target);
    if (!unit) {
      const needed = this.getRequiredUnitLabel(target.type);
      this.showToast(`Waiting: no available ${needed} right now.`, 'warning');
      return;
    }

    const removed = this.heap.removeById(id);
    if (removed) {
      this.executeDispatch(removed, unit);
    }
  }

  markEnRoute(id) {
    const req = this.active.find((item) => item.id === id);
    if (!req || req.status === REQUEST_STATUS.EN_ROUTE) return;

    req.status = REQUEST_STATUS.EN_ROUTE;
    req.enRouteAt = Date.now();

    this.auditLog.push({
      level: 'INFO',
      event: 'EN_ROUTE',
      message: `Unit ${req.assignedUnitId} is now EN ROUTE to ${req.id}.`
    });
    this.saveState();
    this.renderAll();
  }

  generateNextUnitId(type) {
    const prefix = VEHICLE_META[type]?.prefix || 'UNIT';
    let num = 1;
    while (this.resources.some((u) => u.unitId === `${prefix}-${String(num).padStart(2, '0')}`)) {
      num++;
    }
    return `${prefix}-${String(num).padStart(2, '0')}`;
  }

  handleAddVehicle() {
    const type = this.dom.newUnitType.value;
    const zone = this.dom.newUnitZone.value;
    let unitId = this.dom.newUnitId.value.trim().toUpperCase();

    if (!unitId) {
      unitId = this.generateNextUnitId(type);
    } else if (this.resources.some((u) => u.unitId.toUpperCase() === unitId)) {
      this.showToast(`Vehicle ID "${unitId}" already exists.`, 'error');
      return;
    }

    const newUnit = new ResourceUnit({
      unitId,
      type,
      status: UNIT_STATUS.AVAILABLE,
      currentZone: zone
    });

    this.resources.push(newUnit);
    this.auditLog.push({
      level: 'SUCCESS',
      event: 'FLEET_ADD',
      message: `Added ${newUnit.unitId} (${VEHICLE_META[type]?.label || type}) to ${zone}.`
    });

    this.saveState();
    this.renderAll();
    this.dom.addVehicleForm.reset();
    this.showToast(`Added vehicle ${newUnit.unitId}`, 'success');
  }

  deleteVehicle(unitId) {
    const idx = this.resources.findIndex((u) => u.unitId === unitId);
    if (idx === -1) return;

    const unit = this.resources[idx];
    if (unit.status === UNIT_STATUS.BUSY) {
      this.showToast(`Cannot delete ${unitId} while assigned to an active mission.`, 'error');
      return;
    }

    this.resources.splice(idx, 1);
    this.auditLog.push({
      level: 'INFO',
      event: 'FLEET_DEL',
      message: `Removed vehicle ${unit.unitId} (${VEHICLE_META[unit.type]?.label || unit.type}) from fleet.`
    });

    this.saveState();
    this.renderAll();
    this.showToast(`Removed vehicle ${unit.unitId}`, 'warning');
  }

  markResolved(id) {
    const idx = this.active.findIndex((item) => item.id === id);
    if (idx === -1) return;

    const [req] = this.active.splice(idx, 1);
    const now = Date.now();
    req.status = REQUEST_STATUS.RESOLVED;
    req.resolvedAt = now;

    const unit = this.resources.find((u) => u.unitId === req.assignedUnitId);
    if (unit) {
      unit.status = UNIT_STATUS.AVAILABLE;
      unit.assignedRequestId = null;
    }

    this.completed.unshift(req);
    const totalTime = formatDuration(req.resolvedAt - req.timestamp);

    this.auditLog.push({
      level: 'SUCCESS',
      event: 'RESOLVED',
      message: `${req.id} resolved in ${totalTime}. Unit ${req.assignedUnitId} returned to AVAILABLE.`
    });

    this.saveState();
    this.renderAll();
    this.showToast(`${req.id} resolved (${totalTime})`, 'success');
  }

  toggleUnitMaintenance(unitId) {
    const unit = this.resources.find((u) => u.unitId === unitId);
    if (!unit || unit.status === UNIT_STATUS.BUSY) return;

    unit.status = unit.status === UNIT_STATUS.AVAILABLE
      ? UNIT_STATUS.MAINTENANCE
      : UNIT_STATUS.AVAILABLE;

    this.auditLog.push({
      level: 'INFO',
      event: 'FLEET',
      message: `Unit ${unit.unitId} status changed to ${unit.status}.`
    });

    this.saveState();
    this.renderAll();
  }

  generateNextUnitId(type) {
    const prefix = VEHICLE_META[type]?.prefix || 'UNIT';
    let num = 1;
    while (this.resources.some((u) => u.unitId === `${prefix}-${String(num).padStart(2, '0')}`)) {
      num++;
    }
    return `${prefix}-${String(num).padStart(2, '0')}`;
  }

  handleAddVehicle() {
    const type = this.dom.newUnitType.value;
    const zone = this.dom.newUnitZone.value;
    let unitId = this.dom.newUnitId.value.trim().toUpperCase();

    if (!unitId) {
      unitId = this.generateNextUnitId(type);
    } else if (this.resources.some((u) => u.unitId.toUpperCase() === unitId)) {
      this.showToast(`Vehicle ID "${unitId}" already exists.`, 'error');
      return;
    }

    const newUnit = new ResourceUnit({
      unitId,
      type,
      status: UNIT_STATUS.AVAILABLE,
      currentZone: zone
    });

    this.resources.push(newUnit);
    this.auditLog.push({
      level: 'SUCCESS',
      event: 'FLEET_ADD',
      message: `Added ${newUnit.unitId} (${VEHICLE_META[type]?.label || type}) to ${zone}.`
    });

    this.saveState();
    this.renderAll();
    this.dom.addVehicleForm.reset();
    this.showToast(`Added vehicle ${newUnit.unitId}`, 'success');
  }

  deleteVehicle(unitId) {
    const idx = this.resources.findIndex((u) => u.unitId === unitId);
    if (idx === -1) return;

    const unit = this.resources[idx];
    if (unit.status === UNIT_STATUS.BUSY) {
      this.showToast(`Cannot delete ${unitId} while assigned to an active mission.`, 'error');
      return;
    }

    this.resources.splice(idx, 1);
    this.auditLog.push({
      level: 'INFO',
      event: 'FLEET_DEL',
      message: `Removed vehicle ${unit.unitId} (${VEHICLE_META[unit.type]?.label || unit.type}) from fleet.`
    });

    this.saveState();
    this.renderAll();
    this.showToast(`Removed vehicle ${unit.unitId}`, 'warning');
  }

  clearAllData() {
    localStorage.removeItem(STORAGE_KEY);
    this.initializeCleanState();
    this.renderAll();
    this.showToast('All requests cleared. Fleet reset to ready.', 'success');
  }

  handleRoute() {
    const validPages = ['overview', 'register', 'queue', 'active', 'history', 'fleet', 'internals'];
    const raw = window.location.hash.replace(/^#\/?/, '').trim();
    const page = validPages.includes(raw) ? raw : 'overview';

    this.dom.navLinks.forEach((link) => {
      link.classList.toggle('active', link.dataset.page === page);
    });
    this.dom.pageViews.forEach((view) => {
      view.classList.toggle('active', view.id === `page-${page}`);
    });

    if (page === 'register' && this.dom.callerName) {
      this.dom.callerName.focus();
    }
  }

  navigateTo(page) {
    window.location.hash = `#/${page}`;
    this.handleRoute();
  }

  showToast(message, variant = 'info') {
    const el = document.createElement('div');
    el.className = `toast toast-${variant}`;
    el.textContent = message;
    this.dom.toastContainer.appendChild(el);
    setTimeout(() => {
      el.remove();
    }, 3200);
  }

  renderAll() {
    this.renderKPIs();
    this.renderOverviewNextUp();
    this.renderPendingQueue();
    this.renderActiveOps();
    this.renderCompletedHistory();
    this.renderFleetMatrix();
    this.renderHeapVisualizer();
    this.renderAuditLog();
  }

  renderOverviewNextUp() {
    const top = this.heap.peek();
    if (!top) {
      this.dom.overviewNextUp.innerHTML = `
        <div class="empty-state">
          <div class="empty-state-title">Queue is clear</div>
          <div>No pending emergencies. Use <a href="#/register" style="color: var(--moderate-text);">Register Emergency</a> to submit a new request.</div>
        </div>
      `;
      return;
    }

    const waitMs = Date.now() - top.timestamp;
    const hasEligibleUnit = Boolean(this.findBestAvailableUnit(top));
    const neededLabel = this.getRequiredUnitLabel(top.type);
    this.dom.overviewNextUp.innerHTML = `
      <article class="emergency-card sev-${escapeHtml(top.severity)} heap-root">
        <div class="card-top">
          <div class="card-id-group">
            <span class="ticket-id">${escapeHtml(top.id)}</span>
            <span class="badge badge-${escapeHtml(top.severity)}">${escapeHtml(top.severity)}</span>
            <span class="badge badge-next-queue">NEXT UP</span>
            ${!hasEligibleUnit ? `<span class="badge badge-BUSY">WAITING: NO ${escapeHtml(neededLabel.toUpperCase())}</span>` : ''}
          </div>
          <span class="score-pill">SCORE ${top.dynamicScore}</span>
        </div>
        <div class="card-title-row">
          <span class="card-type">${escapeHtml(top.type)} Emergency</span>
          <span class="card-zone">${escapeHtml(top.zone)}</span>
        </div>
        <p class="card-desc">${escapeHtml(top.description)}</p>
        <div class="card-meta-footer">
          <div class="caller-meta">
            <span><strong>${escapeHtml(top.callerName)}</strong></span>
            <span class="mono">${escapeHtml(top.contact)}</span>
            <span>Wait: <strong class="mono">${formatDuration(waitMs)}</strong></span>
          </div>
          <button type="button" class="btn btn-dispatch" data-action="dispatch" data-id="${escapeHtml(top.id)}">
            ${hasEligibleUnit ? 'Dispatch Unit' : 'Waiting for Unit'}
          </button>
        </div>
      </article>
    `;
  }

  renderKPIs() {
    const pendingCount = this.heap.size();
    const activeCount = this.active.length;
    const availableCount = this.resources.filter((u) => u.status === UNIT_STATUS.AVAILABLE).length;

    const dispatchedRecords = [...this.active, ...this.completed].filter((r) => r.dispatchedAt);
    let avgDispatchText = '--';
    if (dispatchedRecords.length > 0) {
      const totalDispatchMs = dispatchedRecords.reduce(
        (sum, r) => sum + Math.max(0, r.dispatchedAt - r.timestamp),
        0
      );
      avgDispatchText = formatDuration(totalDispatchMs / dispatchedRecords.length);
    }

    this.dom.kpiActiveEmergencies.textContent = String(pendingCount + activeCount);
    this.dom.kpiAvailableUnits.textContent = `${availableCount}/${this.resources.length}`;
    this.dom.kpiAvgDispatchTime.textContent = avgDispatchText;
    this.dom.kpiResolvedToday.textContent = String(this.completed.length);

    this.dom.countPending.textContent = String(pendingCount);
    this.dom.countActive.textContent = String(activeCount);
    this.dom.countCompleted.textContent = String(this.completed.length);
    if (this.dom.navFleetBadge) {
      this.dom.navFleetBadge.textContent = `${availableCount}/${this.resources.length}`;
    }
  }

  renderPendingQueue() {
    const ordered = this.heap.getOrderedItems();
    this.dom.btnAutoDispatch.disabled = ordered.length === 0;

    if (ordered.length === 0) {
      this.dom.pendingQueueList.innerHTML = `
        <div class="empty-state">
          <div class="empty-state-title">No pending emergencies</div>
          <div>Submit an emergency on the left to prioritize and dispatch a response unit.</div>
        </div>
      `;
      return;
    }

    const now = Date.now();
    this.dom.pendingQueueList.innerHTML = ordered
      .map((req, index) => {
        const isRoot = index === 0;
        const waitMs = now - req.timestamp;
        const agingPts = Math.floor(Math.max(0, waitMs) / 30000);
        const hasEligibleUnit = Boolean(this.findBestAvailableUnit(req));
        const neededLabel = this.getRequiredUnitLabel(req.type);

        return `
          <article class="emergency-card sev-${escapeHtml(req.severity)} ${isRoot ? 'heap-root' : ''}">
            <div class="card-top">
              <div class="card-id-group">
                <span class="ticket-id">${escapeHtml(req.id)}</span>
                <span class="badge badge-${escapeHtml(req.severity)}">${escapeHtml(req.severity)}</span>
                ${isRoot ? '<span class="badge badge-next-queue">NEXT UP</span>' : ''}
                ${!hasEligibleUnit ? `<span class="badge badge-BUSY">WAITING: NO ${escapeHtml(neededLabel.toUpperCase())}</span>` : ''}
              </div>
              <span class="score-pill" title="Urgency Score (includes +${agingPts} wait aging)">
                SCORE ${req.dynamicScore}
              </span>
            </div>
            <div class="card-title-row">
              <span class="card-type">${escapeHtml(req.type)} Emergency</span>
              <span class="card-zone">${escapeHtml(req.zone)}</span>
            </div>
            <p class="card-desc">${escapeHtml(req.description)}</p>
            <div class="card-meta-footer">
              <div class="caller-meta">
                <span><strong>${escapeHtml(req.callerName)}</strong></span>
                <span class="mono">${escapeHtml(req.contact)}</span>
                <span>Wait: <strong class="mono">${formatDuration(waitMs)}</strong></span>
              </div>
              <button type="button" class="btn btn-dispatch" data-action="dispatch" data-id="${escapeHtml(req.id)}">
                ${hasEligibleUnit ? 'Dispatch Unit' : 'Waiting for Unit'}
              </button>
            </div>
          </article>
        `;
      })
      .join('');
  }

  renderActiveOps() {
    if (this.active.length === 0) {
      this.dom.activeOpsList.innerHTML = `
        <div class="empty-state">
          <div class="empty-state-title">No active dispatches</div>
          <div>Dispatched emergencies will appear here for live status tracking.</div>
        </div>
      `;
      return;
    }

    this.dom.activeOpsList.innerHTML = this.active
      .map((req) => {
        const isEnRoute = req.status === REQUEST_STATUS.EN_ROUTE;
        const originName = req.dispatchedFromZone && req.dispatchedFromZone !== req.zone
          ? (req.dispatchedFromZone.split(' - ')[1] || req.dispatchedFromZone)
          : '';
        const zoneDisplay = originName ? `${req.zone} (${originName})` : req.zone;
        return `
          <article class="emergency-card sev-${escapeHtml(req.severity)}">
            <div class="card-top">
              <div class="card-id-group">
                <span class="ticket-id">${escapeHtml(req.id)}</span>
                <span class="badge badge-${escapeHtml(req.severity)}">${escapeHtml(req.severity)}</span>
                <span class="badge badge-${escapeHtml(req.status)}">${escapeHtml(req.status.replace('_', ' '))}</span>
              </div>
              <span class="score-pill">UNIT: ${escapeHtml(req.assignedUnitId || 'N/A')}</span>
            </div>
            <div class="card-title-row">
              <span class="card-type">${escapeHtml(req.type)} — ${escapeHtml(req.callerName)}</span>
              <span class="card-zone">${escapeHtml(zoneDisplay)}</span>
            </div>
            <p class="card-desc">${escapeHtml(req.description)}</p>

            <div class="mission-steps" aria-label="Mission Progress">
              <div class="mission-step done">1. Dispatched</div>
              <div class="mission-step ${isEnRoute ? 'done' : 'current'}">2. En Route</div>
              <div class="mission-step ${isEnRoute ? 'current' : ''}">3. On Scene</div>
            </div>

            <div class="card-meta-footer">
              <div class="caller-meta">
                <span>Dispatched: <strong class="mono">${formatTime(req.dispatchedAt || req.timestamp)}</strong></span>
                <span class="mono">${escapeHtml(req.contact)}</span>
              </div>
              <div style="display:flex; gap:8px;">
                ${!isEnRoute ? `<button type="button" class="btn btn-step" data-action="enroute" data-id="${escapeHtml(req.id)}">Mark En Route</button>` : ''}
                <button type="button" class="btn btn-resolve" data-action="resolve" data-id="${escapeHtml(req.id)}">Mark Resolved</button>
              </div>
            </div>
          </article>
        `;
      })
      .join('');
  }

  renderCompletedHistory() {
    const query = this.dom.historySearch.value.trim().toLowerCase();
    const typeFilter = this.dom.historyTypeFilter.value;

    const filtered = this.completed.filter((req) => {
      if (typeFilter !== 'ALL' && req.type !== typeFilter) return false;
      if (!query) return true;
      return (
        req.id.toLowerCase().includes(query) ||
        req.callerName.toLowerCase().includes(query) ||
        req.zone.toLowerCase().includes(query) ||
        (req.assignedUnitId || '').toLowerCase().includes(query)
      );
    });

    if (filtered.length === 0) {
      this.dom.completedTableBody.innerHTML = `
        <tr>
          <td colspan="6" style="text-align:center; color: var(--text-muted); padding: 24px;">
            No resolved requests yet.
          </td>
        </tr>
      `;
      return;
    }

    this.dom.completedTableBody.innerHTML = filtered
      .map((req) => {
        const responseTime = req.resolvedAt ? formatDuration(req.resolvedAt - req.timestamp) : '--';
        return `
          <tr>
            <td class="mono"><strong>${escapeHtml(req.id)}</strong></td>
            <td>${escapeHtml(req.type)}</td>
            <td><span class="badge badge-${escapeHtml(req.severity)}">${escapeHtml(req.severity)}</span></td>
            <td>${escapeHtml(req.zone)}</td>
            <td class="mono">${escapeHtml(req.assignedUnitId || 'N/A')}</td>
            <td class="mono">${responseTime}</td>
          </tr>
        `;
      })
      .join('');
  }

  renderFleetMatrix() {
    const availableCount = this.resources.filter((u) => u.status === UNIT_STATUS.AVAILABLE).length;
    this.dom.fleetSummaryMeta.textContent = `${availableCount}/${this.resources.length} Ready`;

    const counts = {
      ALL: this.resources.length,
      AMBULANCE: 0,
      FIRE_TRUCK: 0,
      RESCUE_SQUAD: 0,
      PATROL: 0
    };
    for (const u of this.resources) {
      if (counts[u.type] !== undefined) counts[u.type]++;
    }

    const filters = [
      { key: 'ALL', label: 'All Units' },
      { key: 'AMBULANCE', label: 'Ambulance' },
      { key: 'FIRE_TRUCK', label: 'Fire Truck' },
      { key: 'RESCUE_SQUAD', label: 'Rescue Squad' },
      { key: 'PATROL', label: 'Patrol' }
    ];

    this.dom.fleetFilterBar.innerHTML = filters
      .map((f) => `
        <button type="button" class="filter-pill ${this.fleetFilter === f.key ? 'active' : ''}" data-fleet-filter="${f.key}">
          ${f.label} <span class="mono">(${counts[f.key] ?? 0})</span>
        </button>
      `)
      .join('');

    const visibleUnits = this.fleetFilter === 'ALL'
      ? this.resources
      : this.resources.filter((u) => u.type === this.fleetFilter);

    if (visibleUnits.length === 0) {
      this.dom.fleetGrid.innerHTML = `
        <div class="empty-state" style="grid-column: 1 / -1;">
          <div class="empty-state-title">No vehicles in this category</div>
          <div>Use the Add Response Vehicle form above to register a unit.</div>
        </div>
      `;
      return;
    }

    this.dom.fleetGrid.innerHTML = visibleUnits
      .map((unit) => {
        const isBusy = unit.status === UNIT_STATUS.BUSY;
        const toggleLabel = unit.status === UNIT_STATUS.MAINTENANCE ? 'Set Ready' : 'Maint.';
        const meta = VEHICLE_META[unit.type] || { label: unit.type, icon: '' };

        return `
          <div class="unit-card type-${escapeHtml(unit.type)}">
            <div class="unit-card-top">
              <span class="unit-id">${escapeHtml(unit.unitId)}</span>
              <span class="badge badge-${escapeHtml(unit.status)}">${escapeHtml(unit.status)}</span>
            </div>
            <div class="unit-type-chip">
              ${meta.icon}
              <span>${escapeHtml(meta.label)}</span>
            </div>
            <div class="unit-zone" title="${escapeHtml(unit.currentZone)}">${escapeHtml(unit.currentZone)}</div>
            <div class="unit-footer">
              <span class="mono" style="font-size:10px; color:var(--text-muted);">
                ${isBusy ? `Assigned: ${escapeHtml(unit.assignedRequestId)}` : 'Idle'}
              </span>
              ${!isBusy ? `
                <div class="unit-actions">
                  <button type="button" class="btn-mini" data-action="toggle-maintenance" data-unit-id="${escapeHtml(unit.unitId)}">${toggleLabel}</button>
                  <button type="button" class="btn-mini-danger" data-action="delete-unit" data-unit-id="${escapeHtml(unit.unitId)}" title="Delete vehicle">Delete</button>
                </div>
              ` : ''}
            </div>
          </div>
        `;
      })
      .join('');
  }

  renderHeapVisualizer() {
    const heapArr = this.heap.getHeapArray();
    this.dom.heapSizeMeta.textContent = `N = ${heapArr.length}`;

    if (heapArr.length === 0) {
      this.dom.heapVisualizerList.innerHTML = `
        <div class="empty-state" style="padding:18px;">
          Heap array is empty []
        </div>
      `;
      return;
    }

    this.dom.heapVisualizerList.innerHTML = heapArr
      .map((node, i) => {
        const isRoot = i === 0;
        const parentIdx = Math.floor((i - 1) / 2);
        const leftIdx = 2 * i + 1;
        const rightIdx = 2 * i + 2;

        const roleTag = isRoot
          ? 'Root'
          : (i % 2 === 1 ? `Left Child of [${parentIdx}]` : `Right Child of [${parentIdx}]`);

        const childrenInfo = [];
        if (leftIdx < heapArr.length) childrenInfo.push(`L:[${leftIdx}]`);
        if (rightIdx < heapArr.length) childrenInfo.push(`R:[${rightIdx}]`);
        const childrenStr = childrenInfo.length > 0 ? childrenInfo.join(' ') : 'Leaf';

        return `
          <div class="heap-node ${isRoot ? 'is-root' : ''}">
            <div class="heap-node-left">
              <span class="heap-index-tag">Index [${i}] ${roleTag}</span>
              <span><strong>${escapeHtml(node.id)}</strong> · ${escapeHtml(node.type)} (${escapeHtml(node.severity)})</span>
              <span class="heap-relation">${childrenStr}</span>
            </div>
            <span class="heap-score-box">${node.dynamicScore}</span>
          </div>
        `;
      })
      .join('');
  }

  renderAuditLog() {
    const entries = this.auditLog.getLatest(20);
    this.dom.ringBufferMeta.textContent = `${this.auditLog.count}/${this.auditLog.capacity}`;

    if (entries.length === 0) {
      this.dom.auditLogList.innerHTML = '<div class="empty-state" style="padding:16px;">No events logged.</div>';
      return;
    }

    this.dom.auditLogList.innerHTML = entries
      .map((entry) => `
        <div class="audit-item level-${escapeHtml(entry.level)}">
          <div class="audit-item-head">
            <span>[${escapeHtml(entry.event)}]</span>
            <span>${formatTime(entry.timestamp)}</span>
          </div>
          <div class="audit-item-msg">${escapeHtml(entry.message)}</div>
        </div>
      `)
      .join('');
  }
}

// Boot application once DOM is ready
document.addEventListener('DOMContentLoaded', () => {
  window.aegisApp = new AegisController();
});
