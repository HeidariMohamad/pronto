import Dexie from 'dexie';
import { normalizeSemesterId, sameSemesterContent } from './semesterIdentity';

export const db = new Dexie('ProntoDB');

db.version(1).stores({
    records: 'date, note', // 'date' is the primary key (YYYY-MM-DD)
    settings: 'id', // Singleton setting with id='v8'
    semesters: '++id, startDate, endDate', // New table for semesters
    pending_sync: '++id, collection, docId, action, data' // Queue for sync
});

db.version(2).stores({
    records: 'date, note',
    settings: 'id',
    semesters: '++id, startDate, endDate',
    pending_sync: '++id, collection, docId, action, data',
    offline_photos: '&[userId+url], userId'
});

// Older syncs could store the same numeric ID once as a number and once as a string.
db.version(3).stores({
    records: 'date, note',
    settings: 'id',
    semesters: '++id, startDate, endDate',
    pending_sync: '++id, collection, docId, action, data',
    offline_photos: '&[userId+url], userId'
}).upgrade(async transaction => {
    const table = transaction.table('semesters');
    const schedules = await table.toArray();
    for (const schedule of schedules) {
        if (typeof schedule.id !== 'string') continue;
        const id = normalizeSemesterId(schedule.id);
        if (typeof id !== 'number') continue;
        const numeric = await table.get(id);
        if (!numeric) {
            await table.put({ ...schedule, id });
            await table.delete(schedule.id);
        } else if (sameSemesterContent(numeric, schedule)) {
            await table.put({ ...numeric, updatedAt: Math.max(Number(numeric.updatedAt || 0), Number(schedule.updatedAt || 0)) });
            await table.delete(schedule.id);
        }
    }
});

// Helper to get today's ISO string (YYYY-MM-DD) in LOCAL time
export const toLocalISOString = (date) => {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
};

export const getTodayISO = () => {
    return toLocalISOString(new Date());
};

export const getSemesterForDate = async (dateStr) => {
    const semesters = await db.semesters.toArray();
    return semesters.find(s => dateStr >= s.startDate && dateStr <= s.endDate);
};

// Default Settings
export const DEFAULT_SETTINGS = {
    id: 'v8',
    theme: 'classic', // 'classic' (default) | 'liquid-glass' | 'oled'
    language: 'pt',
    tolerance: 10, // Default 10 minutes if enabled (legacy usage, now toggle)
    toleranceMode: 'exit', // 'entry' | 'exit'
    notify: false,
    // Sun=[], Mon-Fri=[8h], Sat=[]
    // 480 mins = 8 hours
    targets: [[], [480], [480], [480], [480], [480], []]
};

// Initialize settings if empty
db.on('populate', () => {
    db.settings.add(DEFAULT_SETTINGS);
});
