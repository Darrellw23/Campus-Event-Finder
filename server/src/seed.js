// Sample data. Event dates are relative to "today" so the demo always has
// upcoming events. Run directly with `npm run seed` to reset the database.
//
// Demo accounts (test values only, for local development):
//   Student   : student@my.unt.edu   / Student123!   (EUID abc1234)
//   Organizer : careers@unt.edu      / Organizer123!
//   Admin     : admin@unt.edu        / Admin123!
import { hashPassword } from './auth.js';
import { transaction } from './db.js';

export const DEMO_USERS = [
  { name: 'Demo Student', email: 'student@my.unt.edu', euid: 'abc1234', password: 'Student123!', role: 'student' },
  { name: 'UNT Career Center', email: 'careers@unt.edu', euid: null, password: 'Organizer123!', role: 'organizer' },
  { name: 'Campus Admin', email: 'admin@unt.edu', euid: null, password: 'Admin123!', role: 'admin' },
];

// [title, category, type, location, dayOffset, startHour, durationHours, organizer, description, accessibility]
const EVENTS = [
  ['Mean Green Welcome Night', 'Social', 'In person', 'Library Mall', 0, 18, 2, 'Student Activities Center',
    'Kick off the semester with music, free food, giveaways and a chance to meet over 100 student organizations.', 'Wheelchair accessible; ASL available on request'],
  ['Tech Career Workshop', 'Career', 'In person', 'Discovery Park, Room B155', 2, 15, 2, 'careers',
    'Meet employers, learn resume strategies, and explore technology career opportunities. Bring a printed resume for live feedback.', 'Wheelchair accessible; Quiet seating area'],
  ['Homecoming Pep Rally', 'Social', 'In person', 'Library Mall', 3, 17, 1.5, 'Spirit Programs',
    'Get loud for Homecoming! Spirit squads, the Green Brigade band and Scrappy the Eagle.', 'Wheelchair accessible'],
  ['Cybersecurity Club Meeting', 'Academic', 'Hybrid', 'Discovery Park', 3, 18, 1.5, 'Cybersecurity Club',
    'Weekly meeting: capture-the-flag practice and a talk on securing web applications. Beginners welcome.', 'Live captions on the online stream'],
  ['UNT Volleyball vs. Rice', 'Sports', 'In person', 'Super Pit', 4, 19, 2, 'UNT Athletics',
    'Cheer on the Mean Green volleyball team. Free entry with a student ID.', 'Wheelchair accessible; Accessible seating section'],
  ['Open Mic Night', 'Arts & Culture', 'In person', 'University Union', 5, 20, 2, 'Union Programming Council',
    'Poetry, music and comedy from fellow students. Sign up at the door to perform.', 'Wheelchair accessible; Quiet seating area'],
  ['Study Skills Workshop', 'Academic', 'Online', 'Online (Zoom)', 1, 14, 1, 'Learning Center',
    'Practical strategies for note-taking, time management and preparing for finals.', 'Live captions; Recording provided'],
  ['Resume Review Drop-in', 'Career', 'In person', 'Union, Career Center Suite', 2, 15.5, 1, 'careers',
    'Quick 15-minute resume reviews with career coaches. No appointment needed.', 'Wheelchair accessible'],
  ['Yoga on the Lawn', 'Sports', 'In person', 'Union South Lawn', 6, 8, 1, 'Pohl Recreation Center',
    'Start your morning with a relaxing all-levels yoga session. Mats provided.', 'Accessible path to lawn'],
  ['Art Workshop: Watercolor Basics', 'Arts & Culture', 'In person', 'Art Building, Room 223', 7, 14, 2, 'College of Visual Arts & Design',
    'Learn watercolor techniques from CVAD students. All supplies included.', 'Wheelchair accessible'],
  ['Denton Food Bank Volunteer Day', 'Volunteer', 'In person', 'Denton Community Food Center', 8, 9, 3, 'Volunteer UNT',
    'Help sort and pack food donations for local families. Transportation leaves from the Union.', 'Contact organizer for accommodations'],
  ['Spring Career & Internship Fair', 'Career', 'In person', 'Coliseum', 10, 10, 4, 'careers',
    'Over 150 employers hiring for internships and full-time positions across all majors.', 'Wheelchair accessible; ASL available on request; Quiet room available'],
  ['Hackathon Info Session', 'Academic', 'Online', 'Online (Teams)', 9, 18, 1, 'Computer Science & Engineering',
    'Learn about the upcoming 24-hour HackUNT event, team formation and prizes.', 'Live captions'],
  ['International Food Festival', 'Social', 'In person', 'Library Mall', 12, 11, 3, 'International Student Association',
    'Taste dishes from more than 30 countries, prepared by student organizations.', 'Wheelchair accessible'],
  ['Mean Green Basketball', 'Sports', 'In person', 'Super Pit', 11, 19, 2.5, 'UNT Athletics',
    'Men\'s basketball home game. Wear green!', 'Wheelchair accessible; Accessible seating section'],
  ['Campus Cleanup', 'Volunteer', 'In person', 'University Union', 14, 10, 2, 'Office of Sustainability',
    'Join fellow students to keep campus beautiful. Gloves and bags provided.', 'Contact organizer for accommodations'],
];

function atOffset(base, dayOffset, hour) {
  const d = new Date(base);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() + dayOffset);
  d.setMinutes(Math.round(hour * 60));
  return d;
}

export function seed(db, { now = new Date() } = {}) {
  return transaction(db, () => {
    const userIds = {};
    const insertUser = db.prepare('INSERT INTO users (name, email, euid, password_hash, role) VALUES (?, ?, ?, ?, ?)');
    const insertPrefs = db.prepare('INSERT INTO preferences (user_id, categories) VALUES (?, ?)');
    for (const u of DEMO_USERS) {
      const info = insertUser.run(u.name, u.email, u.euid, hashPassword(u.password), u.role);
      userIds[u.role] = Number(info.lastInsertRowid);
      insertPrefs.run(info.lastInsertRowid, u.role === 'student' ? JSON.stringify(['Academic', 'Career']) : '[]');
    }

    const insertEvent = db.prepare(`
      INSERT INTO events (title, description, category, event_type, location, start_time, end_time, organizer_name, organizer_id, accessibility)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
    const ids = {};
    for (const [title, cat, type, loc, day, hour, dur, org, desc, acc] of EVENTS) {
      // Today's events start a couple of hours from now so they are still upcoming.
      const start = day === 0 ? new Date(Math.ceil((now.getTime() + 2 * 3600e3) / 1800e3) * 1800e3) : atOffset(now, day, hour);
      const end = new Date(start.getTime() + dur * 3600e3);
      const isCareer = org === 'careers';
      const info = insertEvent.run(title, desc, cat, type, loc, start.toISOString(), end.toISOString(),
        isCareer ? 'UNT Career Center' : org, isCareer ? userIds.organizer : null, acc);
      ids[title] = Number(info.lastInsertRowid);
    }

    // Demo student starts with two saved events (one within 24h for the reminder banner).
    const save = db.prepare('INSERT INTO saved_events (user_id, event_id) VALUES (?, ?)');
    save.run(userIds.student, ids['Mean Green Welcome Night']);
    save.run(userIds.student, ids['Tech Career Workshop']);
    return { userIds, eventIds: ids };
  });
}

// CLI: node src/seed.js --reset
if (process.argv[1] && process.argv[1].endsWith('seed.js')) {
  const { openDatabase } = await import('./db.js');
  const { config } = await import('./config.js');
  const fs = await import('node:fs');
  if (process.argv.includes('--reset') && fs.existsSync(config.dbFile)) {
    try {
      fs.rmSync(config.dbFile);
    } catch (err) {
      if (err.code !== 'EBUSY' && err.code !== 'EPERM') throw err;
      console.error('The database is in use. Stop the running app (Ctrl+C), then run "npm run seed" again.');
      process.exit(1);
    }
  }
  const db = openDatabase(config.dbFile);
  if (db.prepare('SELECT COUNT(*) AS n FROM users').get().n > 0) {
    console.log('Database already has data. Use --reset to start over.');
  } else {
    seed(db);
    console.log(`Seeded ${EVENTS.length} events and ${DEMO_USERS.length} demo accounts into ${config.dbFile}`);
  }
  db.close();
}
