import React, { useEffect, useRef, useState } from 'react';
import { db } from '../services/db';
import { M2T, T2M } from '../services/stats';
import { useLiveQuery } from 'dexie-react-hooks';
import { Card } from '../components/UI';
import { useTranslation } from '../hooks/useTranslation';
import { Download, Upload, Cloud, HardDrive, LogOut, ShieldCheck, RefreshCw, Sparkles, Sliders, AlertTriangle, Github, Star, ArrowUpRight } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useNavigate } from 'react-router-dom';
import { triggerSync, queueSync, pauseSync, resumeSync } from '../services/sync';
import { api } from '../services/api';
import { prepareMerge, sameSourceSnapshot, selectMergeConflict } from '../services/mergeData';
import { formatPunchType } from '../services/i18n';
import { createPortal } from 'react-dom';
import { IosTimePickerModal } from '../components/IosTimePickerModal';
import { CloudStorage } from '../components/CloudStorage';
import { ContactAdmin } from '../components/ContactAdmin';
import { refreshApp } from '../services/appUpdate';
import { pruneOfflinePhotos } from '../services/offlinePhotos';
import { DeviceBackupStatus } from '../components/BackupStatus';
import { toLocalISOString } from '../services/db';
import { findScheduleConflict } from '../services/scheduleDates';
import { version as appVersion } from '../../package.json';


// Time Range Input Component (Start - End)
const ShiftTimeInput = ({ value, onChange, onDelete }) => {
    const [pickerTarget, setPickerTarget] = useState(null); // 'start' | 'end' | null
    const { t } = useTranslation();

    return (
        <div className="flex items-center gap-2">
            <button
                type="button"
                onClick={() => setPickerTarget('start')}
                className="flex-1 bg-black/30 hover:bg-black/50 border border-white/5 rounded-lg p-2 text-sm font-semibold text-white text-center cursor-pointer active:scale-95 transition-all"
            >
                {value?.start || '08:00'}
            </button>
            <span className="opacity-30 text-xs">-</span>
            <button
                type="button"
                onClick={() => setPickerTarget('end')}
                className="flex-1 bg-black/30 hover:bg-black/50 border border-white/5 rounded-lg p-2 text-sm font-semibold text-white text-center cursor-pointer active:scale-95 transition-all"
            >
                {value?.end || '17:00'}
            </button>
            <button
                type="button"
                onClick={onDelete}
                className="p-1 text-red-500/60 hover:text-red-500"
                title={t('delete')}
            >
                <div className="w-5 h-5 flex items-center justify-center bg-white/5 rounded-full text-xs">×</div>
            </button>

            <IosTimePickerModal
                isOpen={!!pickerTarget}
                initialTime={pickerTarget === 'start' ? (value?.start || '08:00') : (value?.end || '17:00')}
                title={pickerTarget === 'start' ? t('shift_start') : t('shift_end')}
                onConfirm={(newTime) => {
                    if (pickerTarget === 'start') {
                        onChange({ ...value, start: newTime });
                    } else if (pickerTarget === 'end') {
                        onChange({ ...value, end: newTime });
                    }
                }}
                onClose={() => setPickerTarget(null)}
            />
        </div>
    );
};

// Weekly Schedule Editor with Time Range Inputs and Total Hours
const WeeklyScheduleEditor = ({ targets, onChange }) => {
    const { t } = useTranslation();
    const WEEKDAYS = t('weekday_labels');

    const calculateTotal = (dayShifts) => {
        if (!dayShifts) return 0;
        return dayShifts.reduce((acc, shift) => {
            if (typeof shift === 'number') return acc + shift;
            if (shift && shift.start && shift.end) {
                return acc + Math.max(0, T2M(shift.end) - T2M(shift.start));
            }
            return acc;
        }, 0);
    };

    return (
        <div className="space-y-3">
            {WEEKDAYS.map((day, dayIdx) => {
                const dayShifts = targets[dayIdx] || [];
                const totalMinutes = calculateTotal(dayShifts);

                return (
                    <div key={dayIdx} className="bg-white/5 rounded-xl p-3 space-y-2 border border-white/5">
                        <div className="flex justify-between items-end">
                            <span className="font-bold opacity-70 text-xs uppercase tracking-widest">{day}</span>
                            <span className="font-medium text-[var(--primary)] text-sm">{M2T(totalMinutes)}h</span>
                        </div>

                        <div className="space-y-2">
                            {dayShifts.map((shift, sessionIdx) => (
                                <ShiftTimeInput
                                    key={sessionIdx}
                                    value={shift}
                                    onChange={(newVal) => {
                                        const newTargets = targets.map((d, i) => i === dayIdx ? [...d] : d);
                                        newTargets[dayIdx][sessionIdx] = newVal;
                                        onChange(newTargets);
                                    }}
                                    onDelete={() => {
                                        const newTargets = targets.map((d, i) => i === dayIdx ? [...d] : d);
                                        newTargets[dayIdx] = newTargets[dayIdx].filter((_, i) => i !== sessionIdx);
                                        onChange(newTargets);
                                    }}
                                />
                            ))}
                        </div>

                        <button
                            onClick={() => {
                                const newTargets = targets.map((d, i) => i === dayIdx ? [...(d || [])] : (d || []));
                                newTargets[dayIdx].push({ start: '08:00', end: '12:00' });
                                onChange(newTargets);
                            }}
                            className="w-full py-2.5 bg-white/5 rounded-xl text-xs font-medium opacity-50 hover:opacity-100 hover:bg-white/10 transition-all"
                        >
                            {t('add_shift')}
                        </button>
                    </div>
                );
            })}
        </div>
    );
};

function formatBytes(bytes, decimals = 1) {
    if (!bytes || bytes === 0) return '0 B';
    const k = 1024;
    const dm = decimals < 0 ? 0 : decimals;
    const sizes = ['B', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(dm)) + ' ' + sizes[i];
}

const RANDOM_ROBOTS = [
    '/avatar-robot.png', // The purple horned devil bot
    'https://api.dicebear.com/7.x/bottts/svg?seed=Felix&colors=blue,cyan',
    'https://api.dicebear.com/7.x/bottts/svg?seed=Aiden&colors=amber,orange',
    'https://api.dicebear.com/7.x/bottts/svg?seed=Midnight&colors=emerald,teal',
    'https://api.dicebear.com/7.x/bottts/svg?seed=Zoe&colors=purple,pink',
    'https://api.dicebear.com/7.x/bottts/svg?seed=Shadow&colors=slate,zinc'
];

function getConsistentRandomAvatar(identifier = '') {
    if (!identifier) return '/avatar-robot.png';
    let hash = 0;
    for (let i = 0; i < identifier.length; i++) {
        hash = (hash << 5) - hash + identifier.charCodeAt(i);
        hash |= 0;
    }
    const idx = Math.abs(hash) % RANDOM_ROBOTS.length;
    return RANDOM_ROBOTS[idx];
}

export const SettingsPage = () => {
    const [newScheduleOpen, setNewScheduleOpen] = useState(false);
    const settings = useLiveQuery(() => db.settings.get('v8'));
    const { t, lang } = useTranslation();
    const { user, isAdmin, storageUsage, logout, refreshStorage } = useAuth();
    const navigate = useNavigate();

    const [backupMsg, setBackupMsg] = useState('');
    const [syncingNow, setSyncingNow] = useState(false);
    const [mergeReview, setMergeReview] = useState(null);
    const [applyToAll, setApplyToAll] = useState(false);
    const [restoreSettings, setRestoreSettings] = useState(false);
    const [restoreProgress, setRestoreProgress] = useState('');
    const reviewPaused = useRef(false);
    const releaseReview = () => { if (reviewPaused.current) { reviewPaused.current = false; resumeSync(); } };
    useEffect(() => () => { if (reviewPaused.current) { reviewPaused.current = false; resumeSync(); } }, []);

    const finishMerge = async (plan, selections) => {
        setSyncingNow(true);
        let cloudChanges = false;
        let localSaved = false;
        try {
            // Another tab or device may have changed data while the review was open.
            setRestoreProgress(t('Checking for recent changes…'));
            const cloud = await api.get('/api/sync/pull');
            const device = {
                records: await db.records.toArray(),
                semesters: await db.semesters.toArray(),
                settings: await db.settings.get('v8')
            };
            const latest = await prepareMerge(device, cloud, null, { restoringBackup: plan.restoringBackup });
            if (!sameSourceSnapshot(plan, latest, 'device') || !sameSourceSnapshot(plan, latest, 'cloud')) {
                setMergeReview(null);
                setBackupMsg(t("Data changed during review. Nothing was changed; start again to compare the latest versions."));
                return;
            }
            const restored = new Map();
            const restoreTotal = plan.groups.filter(group => group.cloud?.deleted && !(selections[`${group.collection}:${group.key}`] || group.defaultOption || group.options[0]).deleted).length;
            for (const group of plan.groups) {
                const selected = selections[`${group.collection}:${group.key}`] || group.defaultOption || group.options[0];
                if (group.cloud?.deleted && !selected.deleted) {
                    setRestoreProgress(t('Restoring cloud items: {current} of {total}', { current: restored.size + 1, total: restoreTotal }));
                    const result = await api.post('/api/storage/restore', {
                        collection: group.collection, id: String(group.key), deletedAt: group.cloud.value.deletedAt, value: selected.value
                    });
                    restored.set(`${group.collection}:${group.key}`, result.updatedAt);
                    cloudChanges = true;
                }
            }
            const now = Date.now();
            setRestoreProgress(t('Saving restored data on this device…'));
            await db.transaction('rw', db.records, db.settings, db.semesters, db.pending_sync, async () => {
                const pending = [];
                for (const group of plan.groups) {
                    const selected = selections[`${group.collection}:${group.key}`] || group.defaultOption || group.options[0];
                    if (selected.deleted) {
                        const key = group.collection === 'semesters' && /^\d+$/.test(String(group.key)) ? Number(group.key) : group.key;
                        await db[group.collection].delete(key);
                        if (group.collection === 'semesters' && typeof key === 'number') await db.semesters.delete(String(key));
                        await db.pending_sync.where('collection').equals(group.collection).filter(item => item.docId === String(group.key)).delete();
                        continue;
                    }
                    const restoredAt = restored.get(`${group.collection}:${group.key}`);
                    const needsUpload = !restoredAt && (!group.cloud || group.cloud.signature !== selected.signature);
                    const updatedAt = restoredAt || (needsUpload ? Math.max(now, Number(group.cloud?.value.updatedAt || 0) + 1) : Math.max(Number(selected.value.updatedAt || 0), Number(group.cloud?.value.updatedAt || 0)));
                    const value = { ...selected.value, ...(updatedAt ? { updatedAt } : {}) };
                    await db[group.collection].put(value);
                    if (group.collection === 'semesters' && typeof value.id === 'number') await db.semesters.delete(String(value.id));
                    if (needsUpload) pending.push({ collection: group.collection, docId: String(group.key), action: 'upsert', timestamp: now });
                }
                if (pending.length) await db.pending_sync.bulkAdd(pending);
            });
            localSaved = true;
            setRestoreProgress(t('Updating offline photos…'));
            if (user?.id) await pruneOfflinePhotos(user.id).catch(err => console.warn('Could not clean up offline photos:', err));
            setRestoreProgress(t('Syncing restored data to the cloud…'));
            setBackupMsg(t("Changes saved on this device. Syncing..."));
            releaseReview();
            await triggerSync();
            await refreshStorage();
            setMergeReview(null);
            setBackupMsg(t('Sync complete.'));
        } catch (err) {
            console.error('Merge or sync failed:', err);
            setMergeReview(null);
            setBackupMsg(t(localSaved ? 'The data was saved on this device, but cloud sync did not finish. Please sync again.' : cloudChanges ? 'The restore did not finish. Some cloud items were restored; local data was not changed. Please retry.' : 'The restore could not finish. No local data was changed. Please retry.'));
        } finally {
            releaseReview();
            setRestoreProgress('');
            setSyncingNow(false);
        }
    };

    const beginMerge = async (backup = null) => {
        if (reviewPaused.current) return;
        if (!navigator.onLine || !localStorage.getItem('pronto_token')) {
            setBackupMsg(t("Connect to the internet and sign in before syncing or restoring."));
            return;
        }
        setSyncingNow(true);
        setBackupMsg(t("Comparing device and cloud data..."));
        try {
            reviewPaused.current = true;
            await pauseSync();
            const cloud = await api.get('/api/sync/pull');
            const device = {
                records: await db.records.toArray(),
                semesters: await db.semesters.toArray(),
                settings: await db.settings.get('v8')
            };
            const plan = await prepareMerge(device, cloud, backup);
            setRestoreSettings(false);
            if (plan.conflicts.length) {
                setBackupMsg(t("Review the differences before syncing."));
                setApplyToAll(false);
                setMergeReview({ plan, index: 0, selections: {} });
            } else if (plan.restoringBackup) {
                setMergeReview({ plan, index: null, selections: {} });
            } else {
                await finishMerge(plan, {});
            }
        } catch (err) {
            releaseReview();
            console.error('Could not compare data:', err);
            setBackupMsg(t("Could not compare cloud data. Nothing was changed; please retry."));
        } finally {
            setSyncingNow(false);
        }
    };

    const handleSyncNow = () => beginMerge();

    const chooseMergeOption = async (option, preferredSource = null) => {
        const { plan, index, selections } = mergeReview;
        const { selections: next, nextIndex } = selectMergeConflict(plan, index, option, selections, applyToAll, preferredSource);
        if (nextIndex >= 0) setMergeReview({ plan, index: nextIndex, selections: next });
        else if (plan.restoringBackup) setMergeReview({ plan, index: null, selections: next });
        else await finishMerge(plan, next);
    };

    const saveSetting = async (key, value) => {
        if (settings) {
            await db.settings.update('v8', { [key]: value });
            queueSync('settings', 'v8');
        }
    };

    const handleExport = async () => {
        try {
            const records = await db.records.toArray();
            const config = await db.settings.toArray();
            const sems = await db.semesters.toArray();
            const data = { records, settings: config, semesters: sems };
            const blob = new Blob([JSON.stringify(data)], { type: 'application/json' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `pronto-backup-${new Date().toISOString().split('T')[0]}.json`;
            a.click();
            setBackupMsg(t("Backup saved!"));
            setTimeout(() => setBackupMsg(''), 3000);
        } catch {
            setBackupMsg(t("Error exporting"));
        }
    };

    const handleImport = (e) => {
        const file = e.target.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = async (ev) => {
            try {
                const data = JSON.parse(ev.target.result);
                if (!data || typeof data !== 'object' ||
                    (data.records !== undefined && !Array.isArray(data.records)) ||
                    (data.semesters !== undefined && !Array.isArray(data.semesters)) ||
                    (data.settings !== undefined && !Array.isArray(data.settings)) ||
                    (!data.records && !data.semesters && !data.settings)) {
                    throw new Error('Invalid backup format');
                }
                await beginMerge(data);
            } catch (err) {
                console.error('Backup restore failed:', err);
                setBackupMsg(t("Backup could not be restored. Existing local data was kept."));
            }
        };
        reader.onerror = () => setBackupMsg(t("The backup file could not be read."));
        reader.readAsText(file);
        e.target.value = '';
    };

    if (!settings) return <div className="p-6 text-center opacity-50">{t("Loading…")}</div>;

    return (
        <div className="space-y-6 pb-24">
            <div className="flex items-center justify-between gap-3">
                <h2 className="text-2xl font-light">{t('settings_title')}</h2>
                <button
                    type="button"
                    onClick={refreshApp}
                    className="p-2 bg-white/5 hover:bg-white/10 rounded-xl text-slate-300 hover:text-white transition-all flex items-center gap-1.5 text-xs"
                >
                    <RefreshCw size={14} />
                    <span>{t('Refresh')}</span>
                </button>
            </div>

            {/* Account & Storage */}
            {user && (
                <Card className="space-y-4">
                    <p className="text-xs font-bold opacity-50 uppercase tracking-widest">{t('account_cloud_storage')}</p>

                    <div className="flex items-center justify-between">
                        <div className="flex items-center gap-3">
                            <img
                                src={user.avatar_url || user.picture || getConsistentRandomAvatar(user.email || user.id)}
                                referrerPolicy="no-referrer"
                                onError={(e) => {
                                    e.currentTarget.onerror = null;
                                    e.currentTarget.src = getConsistentRandomAvatar(user.email || user.id);
                                }}
                                alt={user.name || 'User'}
                                className="w-11 h-11 rounded-2xl bg-gradient-to-tr from-purple-500/25 to-blue-500/25 border border-white/20 p-0.5 object-cover shadow-lg"
                            />
                            <div>
                                <p className="text-sm font-semibold">{user.name}</p>
                                <p className="text-xs opacity-60">{user.email}</p>
                            </div>
                        </div>

                        <button
                            onClick={logout}
                            title={t("Sign out")}
                            className="p-2 text-red-400/80 hover:text-red-400 hover:bg-white/5 rounded-xl transition-colors"
                        >
                            <LogOut size={18} />
                        </button>
                    </div>

                    {/* Storage Usage Bar */}
                    {(() => {
                        const limitMb = storageUsage?.storageLimitMb || 50;
                        const limitBytes = storageUsage?.storageLimitBytes || (limitMb * 1024 * 1024);
                        const totalBytes = storageUsage?.totalBytes || 0;
                        const rawPercent = limitBytes > 0 ? (totalBytes / limitBytes) * 100 : 0;
                        const percent = Math.min(100, Math.max(1, rawPercent));
                        const isFull = rawPercent >= 100;
                        const isCritical = rawPercent >= 90;
                        const isWarning = rawPercent >= 75 && rawPercent < 90;

                        const barColor = isFull || isCritical
                            ? 'bg-gradient-to-r from-red-600 via-rose-500 to-red-500 shadow-[0_0_12px_rgba(244,63,94,0.8)] animate-pulse'
                            : isWarning
                            ? 'bg-gradient-to-r from-amber-500 to-yellow-400 shadow-[0_0_10px_rgba(251,191,36,0.6)]'
                            : 'bg-gradient-to-r from-blue-500 to-indigo-500';

                        const textColor = isFull || isCritical
                            ? 'text-rose-400 font-bold'
                            : isWarning
                            ? 'text-amber-400 font-bold'
                            : 'text-[var(--primary)] font-semibold';

                        return (
                            <div className="bg-white/5 p-3.5 rounded-2xl space-y-2.5 border border-white/5">
                                <div className="flex justify-between items-center text-xs">
                                    <div className="flex items-center gap-1.5 opacity-80">
                                        <HardDrive size={13} className={textColor} />
                                        <span>{t('storage_used')}</span>
                                        {isFull ? (
                                            <span className="text-[10px] font-bold uppercase tracking-wider text-red-300 bg-red-500/20 px-1.5 py-0.5 rounded border border-red-500/30">
                                                Full
                                            </span>
                                        ) : isWarning ? (
                                            <span className="text-[10px] font-bold uppercase tracking-wider text-amber-300 bg-amber-500/20 px-1.5 py-0.5 rounded border border-amber-500/30">
                                                90%+
                                            </span>
                                        ) : null}
                                    </div>
                                    <span className={textColor}>
                                        {formatBytes(totalBytes)} / {limitMb} MB
                                    </span>
                                </div>

                                <div className="w-full h-2.5 bg-black/50 rounded-full overflow-hidden p-0.5">
                                    <div
                                        className={`h-full rounded-full transition-all duration-500 ${barColor}`}
                                        style={{ width: `${percent}%` }}
                                    />
                                </div>

                                {/* Quota Full Warning Alert Box */}
                                {isCritical && (
                                    <div className={`p-2.5 rounded-xl border text-xs flex items-center justify-between gap-2 ${
                                        isFull ? 'bg-red-500/20 border-red-500/40 text-red-200' : 'bg-amber-500/15 border-amber-500/30 text-amber-200'
                                    }`}>
                                        <div className="flex items-center gap-2">
                                            <AlertTriangle size={15} className={isFull ? 'text-red-400 shrink-0' : 'text-amber-400 shrink-0'} />
                                            <span className="text-[11px] font-medium leading-tight">
                                                {isFull 
                                                    ? 'Storage limit reached! Cloud syncing is paused until space is freed.' 
                                                    : 'Storage is almost full! Consider cleaning up photos in Cloud Storage.'}
                                            </span>
                                        </div>
                                    </div>
                                )}

                                <div className="flex justify-between text-[10px] opacity-60 pt-0.5">
                                    <span>{storageUsage ? `${t('records_label')}: ${formatBytes(storageUsage.dbBytes || 0)} (${storageUsage.recordsCount || 0} ${t('days_label')})` : t('cloud_unavailable')}</span>
                                    {storageUsage && <span>{t('photos_label')}: {formatBytes(storageUsage.filesBytes || 0)} ({storageUsage.filesCount || 0})</span>}
                                </div>
                            </div>
                        );
                    })()}

                    <div className="flex gap-2 pt-1">
                        <button
                            onClick={handleSyncNow}
                            disabled={syncingNow}
                            className="flex-1 py-2.5 bg-white/5 hover:bg-white/10 active:scale-[0.99] rounded-xl text-xs font-medium flex items-center justify-center gap-2 transition-all cursor-pointer"
                        >
                            <RefreshCw size={14} className={syncingNow ? 'animate-spin' : ''} />
                            {syncingNow ? '...' : t('sync_now')}
                        </button>

                        {isAdmin && (
                            <button
                                onClick={() => navigate('/admin')}
                                className="flex-1 py-2.5 bg-purple-500/20 hover:bg-purple-500/30 text-purple-300 rounded-xl text-xs font-semibold flex items-center justify-center gap-2 transition-all border border-purple-500/30 cursor-pointer"
                            >
                                <ShieldCheck size={14} />
                                Admin Dashboard
                            </button>
                        )}
                    </div>
                    {backupMsg && <p role="status" aria-live="polite" className="text-xs text-slate-200">{backupMsg}</p>}
                    <DeviceBackupStatus />
                    <CloudStorage />
                </Card>
            )}

            {/* Data Backup */}
            <Card className="space-y-4">
                <p className="text-xs font-bold opacity-50 uppercase tracking-widest">{t('data_management')}</p>
                <div className="flex gap-3">
                    <button onClick={handleExport} className="flex-1 bg-white/5 py-3 rounded-xl font-medium flex items-center justify-center gap-2 hover:bg-white/10 cursor-pointer">
                        <Download size={16} /> {t('backup')}
                    </button>
                    <label className="flex-1 bg-white/5 py-3 rounded-xl font-medium flex items-center justify-center gap-2 hover:bg-white/10 cursor-pointer">
                        <Upload size={16} /> {t('restore')}
                        <input type="file" accept=".json" className="hidden" onChange={handleImport} />
                    </label>
                </div>
                {backupMsg && <p className="text-center text-xs text-[var(--primary)]">{backupMsg}</p>}
            </Card>

            {/* Language */}
            <Card className="space-y-4">
                <p className="text-xs font-bold opacity-50 uppercase tracking-widest">{t('lang_title')}</p>
                <div className="flex gap-2">
                    <button onClick={() => saveSetting('language', 'pt')} className={`flex-1 py-3 rounded-xl border font-medium cursor-pointer ${settings.language === 'pt' ? 'bg-[var(--primary)] text-white border-transparent' : 'border-white/10'}`}>Português</button>
                    <button onClick={() => saveSetting('language', 'en')} className={`flex-1 py-3 rounded-xl border font-medium cursor-pointer ${settings.language === 'en' ? 'bg-[var(--primary)] text-white border-transparent' : 'border-white/10'}`}>English</button>
                    <button onClick={() => saveSetting('language', 'fa')} className={`flex-1 py-3 rounded-xl border font-medium cursor-pointer ${settings.language === 'fa' ? 'bg-[var(--primary)] text-white border-transparent' : 'border-white/10'}`}>فارسی</button>
                </div>
            </Card>

            {/* Preferences (Notifications & Tolerance) */}
            <Card className="space-y-4">
                <p className="text-xs font-bold opacity-50 uppercase tracking-widest">{t('preferences')}</p>

                <div className="flex items-center justify-between">
                    <span className="text-sm">{t('notify_desc')}</span>
                    <label className="relative inline-flex items-center cursor-pointer">
                        <input
                            type="checkbox"
                            checked={settings.notify}
                            onChange={(e) => {
                                saveSetting('notify', e.target.checked);
                                if (e.target.checked && Notification.permission !== 'granted') Notification.requestPermission();
                            }}
                            className="sr-only peer"
                        />
                        <div className="w-11 h-6 bg-slate-300 dark:bg-white/20 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-[var(--primary)]"></div>
                    </label>
                </div>

                <div className="flex items-center justify-between">
                    <span className="text-sm">{t('tolerance')}</span>
                    <label className="relative inline-flex items-center cursor-pointer">
                        <input
                            type="checkbox"
                            checked={!!settings.tolerance}
                            onChange={(e) => saveSetting('tolerance', e.target.checked ? 10 : 0)}
                            className="sr-only peer"
                        />
                        <div className="w-11 h-6 bg-slate-300 dark:bg-white/20 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-[var(--primary)]"></div>
                    </label>
                </div>

            </Card>

            {/* Semester Management */}
            <Card className="space-y-6">
                <div className="flex justify-between items-center">
                    <p className="text-xs font-bold opacity-50 uppercase tracking-widest">{t('semesters_title')}</p>
                    <button
                        onClick={() => setNewScheduleOpen(true)}
                        className="text-xs bg-[var(--primary)] text-white px-3 py-1.5 rounded-lg font-bold"
                    >
                        {t('add_new')}
                    </button>
                </div>

                {newScheduleOpen && <ScheduleDates onCancel={() => setNewScheduleOpen(false)} />}
                <SemesterList />
            </Card>

            {mergeReview && createPortal((() => {
                const { plan, index, selections } = mergeReview;
                if (index === null) {
                    const settingGroup = plan.groups.find(item => item.collection === 'settings');
                    const backupSettings = settingGroup?.options.find(option => option.sources.includes('backup'));
                    const selected = group => selections[`${group.collection}:${group.key}`] || group.defaultOption || group.options[0];
                    const records = plan.groups.filter(group => group.collection === 'records' && !selected(group).deleted);
                    const added = records.filter(group => !group.options.some(option => option.sources.includes('device'))).length;
                    const missingPhotos = records.reduce((count, group) => count + (selected(group).missingPhotos?.backup || 0), 0);
                    const choices = { device: 0, backup: 0, shared: 0, cloud: 0, deleted: 0 };
                    for (const group of plan.conflicts) {
                        const option = selections[`${group.collection}:${group.key}`];
                        if (!option) continue;
                        if (option.deleted) choices.deleted++;
                        else if (option.sources.includes('device') && option.sources.includes('backup')) choices.shared++;
                        else if (option.sources.includes('device')) choices.device++;
                        else if (option.sources.includes('backup')) choices.backup++;
                        else choices.cloud++;
                    }
                    return <div className="fixed inset-0 z-[1000] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm" role="dialog" aria-modal="true" aria-labelledby="restore-summary-title">
                        <div className="theme-card w-full max-w-md max-h-[85dvh] overflow-y-auto p-5 space-y-4 text-white shadow-2xl">
                            <h3 id="restore-summary-title" className="text-lg font-semibold">{t('Review backup restore')}</h3>
                            {syncingNow && <div role="status" aria-live="polite" className="rounded-xl border border-blue-400/20 bg-blue-400/10 p-3 text-sm text-blue-100"><span className="flex items-center gap-2"><RefreshCw size={16} className="animate-spin shrink-0" />{restoreProgress || t('Preparing restore…')}</span></div>}
                            <p className="text-sm text-slate-300">{t('{count} saved days will be added to this device.', { count: added })}</p>
                            <p className="text-sm text-slate-300">{t('{count} differences reviewed.', { count: plan.conflicts.length })}</p>
                            {plan.conflicts.length > 0 && <p className="text-xs text-slate-400">{t('Device: {device} · Backup: {backup} · Matching device and backup: {shared} · Cloud: {cloud} · Deleted: {deleted}', choices)}</p>}
                            {backupSettings && <label className="flex items-start gap-3 rounded-xl border border-white/15 bg-white/5 p-3 text-sm">
                                <input type="checkbox" checked={restoreSettings} onChange={event => setRestoreSettings(event.target.checked)} className="mt-1" />
                                <span>{t('Restore settings from the backup')}<span className="block text-xs text-slate-400 mt-1">{t('Otherwise, current device settings are kept, including language and theme.')}</span></span>
                            </label>}
                            {missingPhotos > 0 && <p className="rounded-xl bg-amber-500/10 p-3 text-sm text-amber-200">{t('{count} photos in the selected backup records were deleted from the cloud and cannot be restored automatically. They will be missing from the restored records.', { count: missingPhotos })}</p>}
                            <p className="text-xs text-slate-400">{t('Some backup photos may be cloud links. If the original files are no longer available, those photos cannot be restored from the backup alone.')}</p>
                            <button disabled={syncingNow} onClick={() => {
                                const next = { ...selections };
                                if (restoreSettings && backupSettings) next['settings:v8'] = backupSettings;
                                finishMerge(plan, next);
                            }} className="w-full rounded-xl bg-[var(--primary)] p-3 text-sm font-semibold text-white disabled:opacity-50">{syncingNow ? t('Restoring…') : t('Restore backup')}</button>
                            <button disabled={syncingNow} onClick={() => { setMergeReview(null); releaseReview(); setBackupMsg(t('Review cancelled. No data was changed.')); }} className="w-full py-2 text-sm text-slate-300">{t('cancel')}</button>
                        </div>
                    </div>;
                }
                const group = plan.conflicts[index];
                const options = group.options.flatMap(option => applyToAll && plan.restoringBackup && group.collection === 'records' && !option.deleted && option.sources.includes('device') && option.sources.includes('backup')
                    ? ['device', 'backup'].map(preferredSource => ({ option, preferredSource }))
                    : [{ option, preferredSource: null }]);
                return (
                    <div className="fixed inset-0 z-[1000] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm" role="dialog" aria-modal="true" aria-labelledby="merge-title">
                        <div className="theme-card w-full max-w-md max-h-[85dvh] overflow-y-auto p-5 space-y-4 text-white shadow-2xl">
                            <div>
                                <p className="text-xs text-slate-400">{lang === 'pt' ? `Diferença ${index + 1} de ${plan.conflicts.length}` : lang === 'fa' ? `تفاوت ${index + 1} از ${plan.conflicts.length}` : `Difference ${index + 1} of ${plan.conflicts.length}`}</p>
                                <h3 id="merge-title" className="text-lg font-semibold mt-1">
                                    {group.collection === 'records' ? t("Choose the record for {date}", { date: group.key }) : group.collection === 'semesters' ? t("Choose the schedule to keep") : t("Choose the settings to keep")}
                                </h3>
                                <p className="text-xs text-slate-300 mt-2">{t("Select the version you want to keep. Nothing changes until all differences are reviewed.")}</p>
                                {group.cloud?.deleted && <p className="text-xs text-amber-300 mt-2">{t("This item was deleted from the cloud. Choosing a device or backup version restores it there.")}</p>}
                            </div>
                            {plan.restoringBackup && group.collection === 'records' && <label className="flex items-start gap-3 rounded-xl border border-white/15 bg-white/5 p-3 text-sm text-slate-200">
                                <input type="checkbox" checked={applyToAll} onChange={event => setApplyToAll(event.target.checked)} className="mt-1" />
                                <span>{t("Apply this choice to other conflicting days")}
                                    <span className="block text-xs text-slate-400 mt-1">{t("Only days with the chosen device or backup version are included. Other differences still need review.")}</span>
                                </span>
                            </label>}
                            {options.map(({ option, preferredSource }, optionIndex) => (
                                <button key={optionIndex} disabled={syncingNow} onClick={() => chooseMergeOption(option, preferredSource)} className="w-full rounded-xl border border-white/15 bg-white/5 p-3 text-left hover:bg-white/10 space-y-1">
                                    <span className="block text-sm font-semibold">{option.deleted ? t("Keep deleted from cloud") : (preferredSource ? [preferredSource] : option.sources).map(source => ({ device: t("This device"), cloud: t("Cloud"), backup: t("Backup file") }[source])).join(' / ')}</span>
                                    {option.deleted ? (
                                        <span className="block text-xs text-slate-300">{t("Remove this item from this device too.")}</span>
                                    ) : group.collection === 'records' ? (
                                        <span className="block text-xs text-slate-300 break-words">
                                            {(option.value.entries || []).filter(Boolean).map(entry => `${formatPunchType(entry.type, lang)} ${entry.time || ''}${entry.photo ? ' 📷' : ''}`).join(' · ') || t("No punches")}{option.value.note ? ` · ${option.value.note}` : ''}
                                            <span className="flex flex-wrap gap-2 mt-2">{(option.value.entries || []).filter(entry => entry?.photo).map((entry, photoIndex) => <img key={photoIndex} src={entry.photo} alt={`${entry.time || ''} photo`} className="w-12 h-12 object-cover rounded-lg" />)}</span>
                                        </span>
                                    ) : group.collection === 'semesters' ? (
                                        <span className="block text-xs text-slate-300 break-words">{option.value.name || t("Schedule")} · {option.value.startDate} – {option.value.endDate}<br />{t('weekday_labels').map((day, index) => { const shifts = option.value.targets?.[index] || []; return <span key={index} className="block">{day}: {shifts.length ? shifts.map(shift => typeof shift === 'number' ? `${M2T(shift)}h` : `${shift.start}–${shift.end}`).join(', ') : t('No shifts')}</span>; })}</span>
                                    ) : (
                                        <span className="block text-xs text-slate-300 break-words">{t('theme_title')}: {option.value.theme || 'classic'} · {t('lang_title')}: {({pt: 'Português', en: 'English', fa: 'فارسی'})[option.value.language] || 'Português'} · {lang === 'pt' ? 'Tolerância' : lang === 'fa' ? 'تلورانس' : 'Tolerance'}: {option.value.tolerance ? '10' : '0'} min<br />{t('weekday_labels').map((day, index) => { const shifts = option.value.targets?.[index] || []; return <span key={index} className="block">{day}: {shifts.length ? shifts.map(shift => typeof shift === 'number' ? `${M2T(shift)}h` : `${shift.start}–${shift.end}`).join(', ') : t('No shifts')}</span>; })}</span>
                                    )}
                                </button>
                            ))}
                            <button disabled={syncingNow} onClick={() => { setMergeReview(null); releaseReview(); setBackupMsg(t("Review cancelled. No data was changed.")); }} className="w-full py-2 text-sm text-slate-300">{t('cancel')}</button>
                        </div>
                    </div>
                );
            })(), document.body)}

            {/* Visual Theme Selection */}
            {(() => {
                const activeTheme = (!settings?.theme || settings.theme === 'default') ? 'classic' : settings.theme;
                return (
                    <Card className="space-y-3">
                        <p className="text-xs font-bold opacity-50 uppercase tracking-widest">{t('theme_title') || 'Visual Theme'}</p>
                        <div className="grid grid-cols-3 gap-2">
                            <button
                                onClick={() => saveSetting('theme', 'liquid-glass')}
                                className={`py-3 px-2 rounded-2xl text-xs font-semibold border flex flex-col items-center gap-1.5 transition-all cursor-pointer ${activeTheme === 'liquid-glass'
                                        ? 'bg-blue-600/30 text-white border-blue-400/50 shadow-[0_0_15px_rgba(59,130,246,0.3)]'
                                        : 'border-white/10 hover:bg-white/5 text-slate-300'
                                    }`}
                            >
                                <Sparkles size={16} className="text-blue-400" />
                                <span>Liquid Glass</span>
                            </button>

                            <button
                                onClick={() => saveSetting('theme', 'classic')}
                                className={`py-3 px-2 rounded-2xl text-xs font-semibold border flex flex-col items-center gap-1.5 transition-all cursor-pointer ${activeTheme === 'classic'
                                        ? 'bg-slate-700/50 text-white border-slate-400/50 shadow-md'
                                        : 'border-white/10 hover:bg-white/5 text-slate-300'
                                    }`}
                            >
                                <Sliders size={16} className="text-slate-400" />
                                <span>Classic Dark</span>
                            </button>

                            <button
                                onClick={() => saveSetting('theme', 'oled')}
                                className={`py-3 px-2 rounded-2xl text-xs font-semibold border flex flex-col items-center gap-1.5 transition-all cursor-pointer ${activeTheme === 'oled'
                                        ? 'bg-black text-white border-white/40 shadow-md'
                                        : 'border-white/10 hover:bg-white/5 text-slate-300'
                                    }`}
                            >
                                <div className="w-4 h-4 rounded-full bg-black border border-white/40" />
                                <span>OLED Black</span>
                            </button>
                        </div>
                    </Card>
                );
            })()}

            {user && <ContactAdmin />}

            <Card className="space-y-4">
                <div className="flex items-start gap-3">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-amber-400/20 bg-amber-400/10 text-amber-300"><Star size={19} /></span>
                    <div className="min-w-0 pt-0.5">
                        <p className="text-sm font-semibold text-white">{t('github_heading')}</p>
                        <p className="mt-1 text-xs leading-relaxed text-slate-400">{t('github_star_text')}</p>
                    </div>
                </div>
                <a href="https://github.com/HeidariMohamad/pronto" target="_blank" rel="noopener noreferrer" className="flex min-h-11 items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/5 px-4 text-sm font-semibold text-white transition-colors hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--primary)]">
                    <Github size={17} /> {t('github_button')} <ArrowUpRight size={15} className="text-slate-400" />
                </a>
            </Card>
            <p className="pb-4 text-center text-xs font-medium text-slate-500">Pronto V{appVersion}</p>
        </div>
    );
};

const SemesterList = () => {
    const semesters = useLiveQuery(() => db.semesters.toArray());
    const [expandedId, setExpandedId] = useState(null);
    const { t } = useTranslation();

    if (!semesters?.length) return <div className="text-center opacity-30 text-sm py-4">{t('no_semesters')}</div>;

    return (
        <div className="space-y-4">
            {semesters.map(sem => (
                <div key={sem.id} className="bg-white/5 rounded-2xl overflow-hidden border border-white/5">
                    <div
                        className="p-4 flex items-center justify-between cursor-pointer hover:bg-white/5 transition-colors"
                        onClick={() => setExpandedId(expandedId === sem.id ? null : sem.id)}
                    >
                        <div>
                            <input
                                value={sem.name}
                                onClick={(e) => e.stopPropagation()}
                                onChange={(e) => db.semesters.update(sem.id, { name: e.target.value })}
                                className="bg-transparent font-bold border-none p-0 focus:ring-0 outline-none w-full"
                            />
                            <p className="text-xs opacity-50 mt-1">
                                {sem.startDate} — {sem.endDate}
                            </p>
                        </div>
                        <div className="text-xs opacity-50">
                            {expandedId === sem.id ? t('close_label') : t('edit_label')}
                        </div>
                    </div>

                    {expandedId === sem.id && (
                        <div className="p-4 border-t border-white/10 bg-black/20 space-y-4">
                            <ScheduleDates key={sem.id} semester={sem} />

                            <WeeklyScheduleEditor
                                targets={sem.targets}
                                onChange={(newTargets) => db.semesters.update(sem.id, { targets: newTargets })}
                            />

                            <button
                                onClick={() => {
                                    if (confirm(t('delete_semester_confirm'))) db.semesters.delete(sem.id);
                                }}
                                className="w-full py-3 text-red-400 bg-red-400/10 rounded-xl text-sm font-bold mt-4"
                            >
                                {t('delete_semester')}
                            </button>
                        </div>
                    )}
                </div>
            ))}
        </div>
    );
};

const ScheduleDates = ({ semester, onCancel }) => {
    const { t } = useTranslation();
    const today = toLocalISOString(new Date());
    const [startDate, setStartDate] = useState(semester?.startDate || today);
    const [endDate, setEndDate] = useState(semester?.endDate || today);
    const [error, setError] = useState('');
    const [saving, setSaving] = useState(false);

    const saveDates = async event => {
        event.preventDefault();
        if (!startDate || !endDate || startDate > endDate) { setError(t('schedule_invalid_dates')); return; }
        setSaving(true);
        setError('');
        try {
            await db.transaction('rw', db.semesters, async () => {
                const schedules = await db.semesters.toArray();
                const conflict = findScheduleConflict(schedules, startDate, endDate, semester?.id);
                if (conflict) throw new Error(t('schedule_overlap', { name: conflict.name || t('new_semester'), start: conflict.startDate, end: conflict.endDate }));
                if (semester) {
                    if (!schedules.some(s => s.id === semester.id)) throw new Error(t('schedule_save_failed'));
                    await db.semesters.update(semester.id, { startDate, endDate });
                } else {
                    await db.semesters.add({ name: t('new_semester'), startDate, endDate, targets: [[], [], [], [], [], [], []] });
                }
            });
            onCancel?.();
        } catch (err) { setError(err.message || t('schedule_save_failed')); }
        finally { setSaving(false); }
    };

    return <form onSubmit={saveDates} className="space-y-3 rounded-xl bg-black/20 p-3">
        <div className="grid grid-cols-2 gap-4">
            <label className="text-[10px] uppercase tracking-widest text-slate-400">{t('start_label')}<input type="date" required value={startDate} onChange={event => setStartDate(event.target.value)} className="mt-1 w-full rounded-lg border-none bg-white/10 p-2 text-sm text-white" /></label>
            <label className="text-[10px] uppercase tracking-widest text-slate-400">{t('end_label')}<input type="date" required value={endDate} onChange={event => setEndDate(event.target.value)} className="mt-1 w-full rounded-lg border-none bg-white/10 p-2 text-sm text-white" /></label>
        </div>
        {error && <p role="alert" className="text-xs leading-relaxed text-red-300">{error}</p>}
        <div className="flex gap-2"><button type="submit" disabled={saving} className="theme-action-btn flex-1 px-4 py-2 text-xs disabled:opacity-40">{t('save')}</button>{onCancel && <button type="button" onClick={onCancel} className="flex-1 rounded-full bg-white/10 px-4 py-2 text-xs text-slate-200">{t('cancel')}</button>}</div>
    </form>;
};
