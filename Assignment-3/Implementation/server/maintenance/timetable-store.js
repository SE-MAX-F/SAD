import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const defaultDataPath = fileURLToPath(new URL('./full-timetable.json', import.meta.url));
const REQUIRED_FIELDS = ['line_name', 'direction', 'departure_time', 'boarding_point', 'alighting_point', 'calendar'];

function readSeedData() {
  return JSON.parse(readFileSync(defaultDataPath, 'utf8'));
}

function normalizeTrip(body) {
  const clean = {};
  for (const field of [
    'line_name', 'direction', 'departure_time', 'boarding_point', 'alighting_point',
    'calendar', 'route_type', 'stops', 'fare_note', 'reservation_note', 'duration_note',
  ]) {
    clean[field] = String(body?.[field] ?? '').trim();
  }
  const missing = REQUIRED_FIELDS.filter((field) => !clean[field]);
  if (missing.length > 0) {
    const error = new Error('请填写线路名称、方向、发车时刻、上车点、下车点和运行日历。');
    error.status = 400;
    throw error;
  }
  return clean;
}

export function createTimetableStore(database) {
  database.exec(`
    CREATE TABLE IF NOT EXISTS maintenance_shuttle_trips (
      id TEXT PRIMARY KEY,
      line_name TEXT NOT NULL,
      direction TEXT NOT NULL,
      departure_time TEXT NOT NULL,
      boarding_point TEXT NOT NULL,
      alighting_point TEXT NOT NULL,
      calendar TEXT NOT NULL,
      route_type TEXT NOT NULL DEFAULT '',
      stops TEXT NOT NULL DEFAULT '',
      fare_note TEXT NOT NULL DEFAULT '',
      reservation_note TEXT NOT NULL DEFAULT '',
      duration_note TEXT NOT NULL DEFAULT '',
      updated_at TEXT NOT NULL
    ) STRICT;
  `);

  const countRow = database.prepare('SELECT COUNT(*) AS count FROM maintenance_shuttle_trips').get();
  if (countRow.count === 0) {
    const seed = readSeedData();
    const now = new Date().toISOString();
    const insert = database.prepare(`
      INSERT INTO maintenance_shuttle_trips (
        id, line_name, direction, departure_time, boarding_point, alighting_point,
        calendar, route_type, stops, fare_note, reservation_note, duration_note, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const trip of seed.trips) {
      insert.run(
        trip.id, trip.line_name, trip.direction, trip.departure_time,
        trip.boarding_point, trip.alighting_point, trip.calendar,
        trip.route_type ?? '', trip.stops ?? '', trip.fare_note ?? '',
        trip.reservation_note ?? '', trip.duration_note ?? '', now,
      );
    }
  }

  return {
    list() {
      const trips = database.prepare(`
        SELECT id, line_name, direction, departure_time, boarding_point, alighting_point,
               calendar, route_type, stops, fare_note, reservation_note, duration_note, updated_at
        FROM maintenance_shuttle_trips
        ORDER BY line_name ASC, direction ASC, departure_time ASC, id ASC
      `).all();
      return {
        schedule_title: '同济大学嘉定校区出行时刻表（2026.09.14 VER 15.6）',
        trips,
      };
    },

    create(body) {
      const clean = normalizeTrip(body);
      const id = `TRIP-${randomUUID().slice(0, 8).toUpperCase()}`;
      const now = new Date().toISOString();
      database.prepare(`
        INSERT INTO maintenance_shuttle_trips (
          id, line_name, direction, departure_time, boarding_point, alighting_point,
          calendar, route_type, stops, fare_note, reservation_note, duration_note, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        id, clean.line_name, clean.direction, clean.departure_time,
        clean.boarding_point, clean.alighting_point, clean.calendar,
        clean.route_type, clean.stops, clean.fare_note, clean.reservation_note, clean.duration_note, now,
      );
      return { id, ...clean, updated_at: now };
    },

    update(id, body) {
      const existing = database.prepare('SELECT id FROM maintenance_shuttle_trips WHERE id = ?').get(id);
      if (!existing) {
        const error = new Error('未找到对应的班次记录。');
        error.status = 404;
        throw error;
      }
      const clean = normalizeTrip(body);
      const now = new Date().toISOString();
      database.prepare(`
        UPDATE maintenance_shuttle_trips
        SET line_name = ?, direction = ?, departure_time = ?, boarding_point = ?, alighting_point = ?,
            calendar = ?, route_type = ?, stops = ?, fare_note = ?, reservation_note = ?, duration_note = ?, updated_at = ?
        WHERE id = ?
      `).run(
        clean.line_name, clean.direction, clean.departure_time,
        clean.boarding_point, clean.alighting_point, clean.calendar,
        clean.route_type, clean.stops, clean.fare_note, clean.reservation_note, clean.duration_note, now, id,
      );
      return { id, ...clean, updated_at: now };
    },

    remove(id) {
      const info = database.prepare('DELETE FROM maintenance_shuttle_trips WHERE id = ?').run(id);
      if (info.changes === 0) {
        const error = new Error('未找到对应的班次记录。');
        error.status = 404;
        throw error;
      }
      return { deleted: true, id };
    },
  };
}
