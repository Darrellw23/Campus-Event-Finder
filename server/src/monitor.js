// Risk monitoring (Risk Management plan §8 "Risk Thresholds and Metrics" and
// §9 "Risk Triggers"). Records security and reliability events in audit_log,
// and turns counts over the last 24 hours into an OK / Watch / Triggered status
// for each risk in the register.

export const EVENT_TYPES = {
  LOGIN_SUCCESS: 'login_success',
  LOGIN_FAILED: 'login_failed',
  LOGIN_LOCKED: 'login_locked',
  LOGIN_SUSPENDED: 'login_suspended',
  REGISTER: 'register',
  REGISTER_FAILED: 'register_failed',
  PASSWORD_CHANGED: 'password_changed',
  ACCOUNT_SUSPENDED: 'account_suspended',
  ACCOUNT_REACTIVATED: 'account_reactivated',
  SESSIONS_REVOKED: 'sessions_revoked',
  PASSWORD_RESET: 'password_reset_by_admin',
  ROLE_CHANGED: 'role_changed',
  SERVER_ERROR: 'server_error',
  DB_ERROR: 'db_error',
  SLOW_REQUEST: 'slow_request',
  SEARCH_ZERO: 'search_zero_results',
  SAVE_ERROR: 'save_error',
  BACKUP_CREATED: 'backup_created',
  BACKUP_FAILED: 'backup_failed',
  BACKUP_RESTORED: 'backup_restored',
  MAINTENANCE_ON: 'maintenance_on',
  MAINTENANCE_OFF: 'maintenance_off',
  ISSUE_REPORTED: 'issue_reported',
};

const SECURITY_TYPES = [
  'login_success', 'login_failed', 'login_locked', 'login_suspended', 'register', 'password_changed',
  'account_suspended', 'account_reactivated', 'sessions_revoked', 'password_reset_by_admin', 'role_changed',
];

const DAY = 24 * 60 * 60 * 1000;
const RETENTION_DAYS = 90;

// [watch, triggered] thresholds over the last 24 hours.
export const THRESHOLDS = {
  lockouts: [1, 3],
  failedLogins: [20, 50],
  suspended: [1, 1],
  dbErrors: [1, 5],
  serverErrors: [5, 20],
  slowRequests: [3, 10],
  registerFailures: [10, 30],
  zeroSearches: [10, 30],
  saveErrors: [1, 5],
  openReports: [1, 5],
};

const LEVELS = ['ok', 'watch', 'triggered'];
const level = (value, [watch, trig]) => (value >= trig ? 'triggered' : value >= watch ? 'watch' : 'ok');
const worst = (levels) => LEVELS[Math.max(0, ...levels.map((l) => LEVELS.indexOf(l)))];

// Emergency protocols and trigger points from the Risk Management document,
// shown next to each live indicator so the owner knows what to do.
export const PLAYBOOK = {
  R1: {
    prevention: ['Password encryption and safe authentication', 'Validate user input', 'Test and update regularly'],
    emergency: ['Deactivate hacked accounts temporarily (Users → Deactivate)', 'Reset passwords and sign the account out everywhere', 'Patch the vulnerability, then reactivate access'],
  },
  R2: {
    prevention: ['Frequent automatic database backups', 'Watch database errors and integrity', 'Test database functionality regularly'],
    emergency: ['Turn on maintenance mode to pause changes', 'Restore data from the latest good backup', 'Fix the fault, verify, then turn maintenance mode off'],
  },
  R3: {
    prevention: ['Health check endpoint', 'Users see a clear banner when the server is unreachable'],
    emergency: ['Restart the server (npm start)', 'Check server logs for the failing requests', 'Turn on maintenance mode if the problem affects saved data'],
  },
  R4: {
    prevention: ['Automated login/registration tests', 'Field-level validation with clear error messages'],
    emergency: ['Investigate failed logins in the Security Log', 'Roll back to the last working version if needed', 'Re-test login and registration before restoring access'],
  },
  R5: {
    prevention: ['Search tests for keywords and filters', 'Track searches that return no results'],
    emergency: ['Review zero-result searches and user reports', 'Fix search/filter logic or event data', 'Re-run the search tests'],
  },
  R6: {
    prevention: ['Idempotent saves with automatic retry', 'Transactions for multi-row changes'],
    emergency: ['Check save errors and user reports', 'Restore saved events from backup if data was lost', 'Repair and re-test saving'],
  },
  R7: { prevention: ['Internal deadlines before the due date'], emergency: ['Reassign tasks and adjust the timeline'] },
  R8: { prevention: ['GroupMe + Teams meetings', 'Trello board'], emergency: ['Improve coordination; hold an extra meeting'] },
  R9: { prevention: ['Review scope at each sprint'], emergency: ['Review and update project scope with the team'] },
  R10: {
    prevention: ['Automated API tests (npm test)', 'Test before every submission'],
    emergency: ['Perform additional testing and fix bugs', 'Add a test for every reported bug'],
  },
};

export const DEFAULT_RISKS = [
  ['R1', 'Security breaches', 'M', 'H', 'Security / Backend Team', 'Secure accounts and fix vulnerabilities'],
  ['R2', 'Database failure', 'M', 'H', 'Database Team', 'Restore backup and repair database'],
  ['R3', 'Server downtime', 'M', 'M', 'Backend Team', 'Restore server and application access'],
  ['R4', 'Login and registration errors', 'M', 'H', 'Authentication Team', 'Fix authentication and retest'],
  ['R5', 'Search function errors', 'M', 'H', 'Frontend / Backend Team', 'Debug search and filters'],
  ['R6', 'Data saving errors', 'M', 'M', 'Database Team', 'Repair saving functionality'],
  ['R7', 'Schedule delays', 'M', 'H', 'Project Manager', 'Reassign tasks and adjust timeline'],
  ['R8', 'Communication problems', 'L', 'M', 'Project Manager', 'Improve coordination and meetings'],
  ['R9', 'Changing requirements', 'M', 'M', 'Project Manager', 'Review and update project scope'],
  ['R10', 'Inadequate testing', 'M', 'H', 'Testing Team', 'Perform additional testing and fix bugs'],
];

/** Make sure the register exists (fresh/upgraded databases, after a restore). */
export function ensureRiskRegister(db) {
  const addRisk = db.prepare('INSERT OR IGNORE INTO risks (id, title, probability, impact, owner, response) VALUES (?, ?, ?, ?, ?, ?)');
  for (const r of DEFAULT_RISKS) addRisk.run(...r);
}

export function createMonitor(db, { log = console } = {}) {
  const insert = db.prepare('INSERT INTO audit_log (type, user_id, identifier, ip, detail) VALUES (?, ?, ?, ?, ?)');
  const countStmt = db.prepare('SELECT COUNT(*) AS n FROM audit_log WHERE type = ? AND created_at >= ?');

  ensureRiskRegister(db);
  db.prepare('DELETE FROM audit_log WHERE created_at < ?').run(new Date(Date.now() - RETENTION_DAYS * DAY).toISOString());

  const monitor = {
    record(type, { userId = null, identifier = null, ip = null, detail = '' } = {}) {
      try {
        insert.run(type, userId, identifier ? String(identifier).slice(0, 120) : null, ip, String(detail).slice(0, 500));
      } catch (err) {
        // Monitoring must never break the request that is being monitored.
        log.error('[monitor] could not record event', type, err.message);
      }
    },
    count(type, sinceMs = DAY) {
      return countStmt.get(type, new Date(Date.now() - sinceMs).toISOString()).n;
    },
    securityLog({ limit = 100, userId } = {}) {
      const marks = SECURITY_TYPES.map(() => '?').join(',');
      const rows = userId
        ? db.prepare(`SELECT * FROM audit_log WHERE user_id = ? AND type IN (${marks}) ORDER BY id DESC LIMIT ?`).all(userId, ...SECURITY_TYPES, limit)
        : db.prepare(`SELECT a.*, u.name AS user_name FROM audit_log a LEFT JOIN users u ON u.id = a.user_id ORDER BY a.id DESC LIMIT ?`).all(limit);
      return rows.map((r) => ({
        id: r.id, type: r.type, userId: r.user_id, userName: r.user_name, identifier: r.identifier,
        ip: r.ip, detail: r.detail, at: r.created_at,
      }));
    },
    topZeroSearches(limit = 10) {
      return db.prepare(`
        SELECT lower(detail) AS query, COUNT(*) AS n, MAX(created_at) AS last
        FROM audit_log WHERE type = 'search_zero_results' AND created_at >= ?
        GROUP BY lower(detail) ORDER BY n DESC, last DESC LIMIT ?`)
        .all(new Date(Date.now() - 7 * DAY).toISOString(), limit);
    },
  };
  return monitor;
}

/** Builds the live risk register: stored rows + indicators + playbook. */
export function riskReport({ db, monitor, backups, maintenance }) {
  const c = (t) => monitor.count(t);
  const openReports = (cat) => db.prepare("SELECT COUNT(*) AS n FROM issue_reports WHERE status = 'open' AND category IN (" +
    cat.map(() => '?').join(',') + ')').get(...cat).n;
  const suspended = db.prepare("SELECT COUNT(*) AS n FROM users WHERE status = 'suspended'").get().n;
  const backup = backups.status();

  const ind = (label, value, thresholds, unit = 'in last 24 h') => ({
    label, value, unit, status: level(value, thresholds), thresholds: { watch: thresholds[0], triggered: thresholds[1] },
  });
  const flag = (label, ok, detail, bad = 'triggered') => ({ label, value: detail, unit: '', status: ok ? 'ok' : bad });

  const indicators = {
    R1: [
      ind('Account lockouts (dubious login attempts)', c('login_locked'), THRESHOLDS.lockouts),
      flag('Deactivated accounts', suspended === 0, `${suspended} currently`, 'watch'),
      ind('Open security reports (exposed info)', openReports(['security']), THRESHOLDS.openReports, 'open'),
    ],
    R2: [
      ind('Database errors', c('db_error'), THRESHOLDS.dbErrors),
      flag('Database integrity check', backup.integrity === 'ok', backup.integrity),
      flag('Latest good backup', !backup.overdue, backup.latest ? `${backup.latest.ageHours} h old` : 'none yet', 'watch'),
      ind('Failed backups', c('backup_failed'), [1, 2]),
    ],
    R3: [
      ind('Server errors (5xx)', c('server_error'), THRESHOLDS.serverErrors),
      ind('Requests slower than 5 s (N-FR-01)', c('slow_request'), THRESHOLDS.slowRequests),
      flag('Maintenance mode', !maintenance.isOn(), maintenance.isOn() ? 'ON — changes paused' : 'off', 'watch'),
    ],
    R4: [
      ind('Failed logins', c('login_failed'), THRESHOLDS.failedLogins),
      ind('Failed registrations', c('register_failed'), THRESHOLDS.registerFailures),
      ind('Open login reports', openReports(['login']), THRESHOLDS.openReports, 'open'),
    ],
    R5: [
      ind('Searches with no results', c('search_zero_results'), THRESHOLDS.zeroSearches),
      ind('Open search / event-info reports', openReports(['search', 'event-info']), THRESHOLDS.openReports, 'open'),
    ],
    R6: [
      ind('Save errors', c('save_error'), THRESHOLDS.saveErrors),
      ind('Open saving reports', openReports(['saving']), THRESHOLDS.openReports, 'open'),
    ],
  };

  const rows = db.prepare('SELECT * FROM risks').all()
    .sort((a, b) => Number(a.id.slice(1)) - Number(b.id.slice(1)));
  const priority = (p, i) => {
    const score = { L: 1, M: 2, H: 3 };
    const s = score[p] * score[i];
    return s >= 6 ? 'High' : s >= 3 ? 'Medium' : 'Low';
  };
  return rows.map((r) => {
    const list = indicators[r.id] || [];
    return {
      id: r.id, title: r.title, probability: r.probability, impact: r.impact,
      priority: priority(r.probability, r.impact), owner: r.owner, response: r.response,
      status: r.status, notes: r.notes, updatedAt: r.updated_at,
      automated: list.length > 0,
      health: list.length ? worst(list.map((x) => x.status)) : 'manual',
      indicators: list,
      playbook: PLAYBOOK[r.id] || { prevention: [], emergency: [] },
    };
  });
}
