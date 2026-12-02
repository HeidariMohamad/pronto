import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import { useDailyRecord } from '../hooks/useDailyRecord';
import { M2T, formatDurationHM, groupEntriesIntoSessions } from '../services/stats';
import { 
    ChevronLeft, 
    ChevronRight, 
    Fingerprint, 
    CalendarDays,
    Camera, 
    Trash2, 
    ChevronDown, 
    ChevronUp,
    Sparkles,
    X
} from 'lucide-react';
import { useTranslation } from '../hooks/useTranslation';
import { formatPunchType } from '../services/i18n';
import { toLocalISOString } from '../services/db';
import { api } from '../services/api';
import { optimizeImage } from '../services/imageOptimizer';
import { IosTimePickerModal } from '../components/IosTimePickerModal';
import { OfflinePhoto } from '../components/OfflinePhoto';
import { useAuth } from '../context/AuthContext';

export const HomePage = () => {
    const [activeDate, setActiveDate] = useState(new Date());
    const { record, stats, scheduleStatus, addEntry, updateEntry, saveUploadedPhoto, deleteEntry, updateNote } = useDailyRecord(toLocalISOString(activeDate));
    const { user } = useAuth();
    const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
    const [entryToDelete, setEntryToDelete] = useState(null);
    const [selectedImage, setSelectedImage] = useState(null);
    const [editingTimePicker, setEditingTimePicker] = useState(null);
    const cameraInputRef = useRef(null);
    const cameraEntryRef = useRef(null);
    const [processingPhoto, setProcessingPhoto] = useState(false);
    const [photoMessage, setPhotoMessage] = useState('');
    const [stampError, setStampError] = useState(false);
    const [scheduleDialogOpen, setScheduleDialogOpen] = useState(false);
    const scheduleCloseRef = useRef(null);
    const [collapsedTurns, setCollapsedTurns] = useState({});
    const { t, lang } = useTranslation();

    useEffect(() => {
        if (!scheduleDialogOpen) return undefined;
        const previousFocus = document.activeElement;
        scheduleCloseRef.current?.focus();
        const onKeyDown = event => { if (event.key === 'Escape') setScheduleDialogOpen(false); };
        document.addEventListener('keydown', onKeyDown);
        return () => { document.removeEventListener('keydown', onKeyDown); previousFocus?.focus?.(); };
    }, [scheduleDialogOpen]);

    const changeDate = (days) => {
        const d = new Date(activeDate);
        d.setDate(d.getDate() + days);
        setActiveDate(d);
    };

    const handleQuickStamp = async () => {
        if (scheduleStatus === 'missing' || scheduleStatus === 'conflict') { setScheduleDialogOpen(true); return; }
        if (scheduleStatus !== 'covered') return;
        setStampError(false);
        const n = new Date();
        const time = `${String(n.getHours()).padStart(2, '0')}:${String(n.getMinutes()).padStart(2, '0')}`;
        const count = record.entries?.length || 0;
        const typeBase = lang === 'pt' ? (count % 2 === 0 ? 'Entrada' : 'Saída') 
                       : lang === 'fa' ? (count % 2 === 0 ? 'ورود' : 'خروج')
                       : (count % 2 === 0 ? 'In' : 'Out');
        const type = `${typeBase} ${Math.floor(count / 2) + 1}`;
        try { await addEntry(time, type); }
        catch (err) { console.error('Could not save punch:', err); setStampError(true); }
    };

    const handlePhoto = async ({ blob, dataUrl }, entryId) => {
        setProcessingPhoto(true);
        setPhotoMessage(t('photo_processing'));
        try {
            await updateEntry(entryId, 'photo', dataUrl);
            if (navigator.onLine && localStorage.getItem('pronto_token')) {
                try {
                    const extension = blob.type === 'image/jpeg' ? 'jpg' : blob.type === 'image/png' ? 'png' : 'webp';
                    const uploadRes = await api.uploadPhoto(blob, `punch_${entryId}.${extension}`);
                    if (!uploadRes?.url) throw new Error('Upload returned no photo URL');
                    if (!user?.id) throw new Error('Account is unavailable');
                    await saveUploadedPhoto(entryId, dataUrl, uploadRes.url, blob, user.id);
                    setPhotoMessage('');
                } catch (err) {
                    console.warn('Photo saved locally; upload failed:', err);
                    setPhotoMessage(t('photo_saved_locally'));
                }
            } else {
                setPhotoMessage(t('photo_saved_locally'));
            }
        } catch (err) {
            console.error('Failed to process photo:', err);
            setPhotoMessage(t('photo_failed'));
        } finally {
            setProcessingPhoto(false);
        }
    };

    const openCamera = (entryId) => {
        cameraEntryRef.current = entryId;
        cameraInputRef.current?.click();
    };

    const handleCameraFile = async (event) => {
        const input = event.currentTarget;
        const file = input.files?.[0];
        const entryId = cameraEntryRef.current;
        if (!file || entryId == null) return;
        setProcessingPhoto(true);
        setPhotoMessage(t('photo_processing'));
        try {
            const photo = await optimizeImage(file, 1024, 0.75, false, { mimeType: 'image/jpeg' });
            await handlePhoto(photo, entryId);
        } catch (err) {
            console.error('Photo preparation failed:', err);
            setPhotoMessage(t('photo_failed'));
            setProcessingPhoto(false);
        } finally {
            input.value = '';
        }
    };

    const confirmDelete = (id) => {
        setEntryToDelete(id);
        setIsDeleteModalOpen(true);
    };

    const executeDelete = () => {
        if (entryToDelete) deleteEntry(entryToDelete);
        setIsDeleteModalOpen(false);
        setEntryToDelete(null);
    };

    const toggleTurnCollapse = (turnNumber) => {
        setCollapsedTurns(prev => ({
            ...prev,
            [turnNumber]: !prev[turnNumber]
        }));
    };

    const WEEKDAYS = t('weekday_labels');

    const handleDateChange = (e) => {
        if (e.target.value) {
            setActiveDate(new Date(e.target.value + 'T00:00:00'));
        }
    };

    const count = record.entries?.length || 0;
    const nextAction = count % 2 === 0 ? 'entry' : 'exit';
    const isPositiveBalance = stats.balance >= 0;

    // Group entries into sessions & intervals
    const timelineItems = groupEntriesIntoSessions(record.entries || []);

    return (
        <div className="space-y-4 pb-28 animate-fade-in">
            <div className="space-y-2">
            {/* Date Switcher */}
            <div className="home-date-switcher text-center space-y-0.5">
                <p className="text-[11px] font-bold uppercase tracking-widest text-emerald-400">
                    {WEEKDAYS[activeDate.getDay()]}
                </p>

                <div className="flex items-center justify-center gap-3">
                    <button
                        onClick={() => changeDate(-1)}
                        className="p-1 text-slate-400 hover:text-white active:scale-90 transition-transform"
                    >
                        <ChevronLeft size={22} />
                    </button>

                    <label className="text-lg font-medium cursor-pointer relative text-slate-100 hover:text-white transition-colors">
                        {activeDate.toLocaleDateString(lang === 'pt' ? 'pt-BR' : lang === 'fa' ? 'fa-IR' : 'en-US', { day: 'numeric', month: 'long' })}
                        <input
                            type="date"
                            className="absolute opacity-0 inset-0 w-full h-full cursor-pointer"
                            onChange={handleDateChange}
                            value={toLocalISOString(activeDate)}
                        />
                    </label>

                    <button
                        onClick={() => changeDate(1)}
                        className="p-1 text-slate-400 hover:text-white active:scale-90 transition-transform"
                    >
                        <ChevronRight size={22} />
                    </button>
                </div>
            </div>

            {/* Top 3 Stat Cards */}
            <div className="grid grid-cols-3 gap-2.5">
                <div className="theme-stat-pill px-2 py-2 text-center flex flex-col items-center justify-center">
                    <p className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider mb-0.5">
                        {t('worked')}
                    </p>
                    <p className="text-xl font-bold tracking-tight text-white">
                        {M2T(stats.worked)}
                    </p>
                </div>

                <div className={`theme-stat-pill px-2 py-2 text-center flex flex-col items-center justify-center border ${
                    isPositiveBalance 
                        ? 'border-emerald-500/30 text-emerald-400' 
                        : 'border-red-500/30 text-red-400'
                }`}>
                    <p className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider mb-0.5">
                        {t('balance')}
                    </p>
                    <p className="text-xl font-bold tracking-tight">
                        {isPositiveBalance && stats.balance > 0 ? `+${M2T(stats.balance)}` : M2T(stats.balance)}
                    </p>
                </div>

                <div className="theme-stat-pill px-2 py-2 text-center flex flex-col items-center justify-center">
                    <p className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider mb-0.5">
                        {t('journey')}
                    </p>
                    <p className="text-xl font-bold tracking-tight text-white">
                        {M2T(stats.totalTarget || 0)}
                    </p>
                </div>
            </div>

            {/* Predicted Exit Time Card */}
            {scheduleStatus === 'covered' && stats.prediction && (
                <div className="theme-card px-3 py-2 relative overflow-hidden bg-gradient-to-r from-blue-600/30 via-indigo-600/20 to-purple-600/20 border-blue-400/30 shadow-lg shadow-blue-500/10">
                    <div className="flex justify-between items-center relative z-10">
                        <div>
                            <div className="flex items-center gap-1.5 text-blue-300 text-xs font-semibold uppercase tracking-wider mb-0.5">
                                <Sparkles size={13} />
                                {t('prediction')}
                            </div>
                            <h2 className="text-3xl font-light tracking-tight text-white">
                                {M2T(stats.prediction)}
                            </h2>
                        </div>
                        <Fingerprint className="w-10 h-10 text-blue-400/15" />
                    </div>
                </div>
            )}

            {/* Hero Stamp Action Button */}
            <div className="flex justify-center pt-1">
                <button
                    onClick={handleQuickStamp}
                    disabled={scheduleStatus === 'loading'}
                    className="theme-action-btn w-full max-w-[280px] py-2.5 px-6 flex items-center justify-center gap-3 text-base shadow-xl disabled:opacity-40"
                >
                    <Fingerprint className="w-6 h-6 text-white" />
                    <span>{t(nextAction)}</span>
                </button>
            </div>
            {stampError && <p role="alert" className="text-center text-xs text-red-300">{t('stamp_failed')}</p>}
            </div>

            {photoMessage && <p role="status" aria-live="polite" className="text-center text-xs text-slate-300">{photoMessage}</p>}

            {/* Timeline: Grouped Sessions (Turnos) & Breaks (Intervalos) */}
            <div className="space-y-3">
                {timelineItems.map((item) => {
                    if (item.type === 'interval') {
                        return (
                            <div
                                key={item.id}
                                className="theme-interval-card p-3 flex items-center justify-between text-xs text-slate-300"
                            >
                                <div className="flex items-center gap-2.5">
                                    <div>
                                        <span className="font-semibold text-slate-400 uppercase tracking-wider text-[10px] block">
                                            {t('interval')}
                                        </span>
                                        <span className="text-slate-200 font-medium">
                                            {item.from} → {item.to}
                                        </span>
                                    </div>
                                </div>

                                <span className="px-3 py-1 bg-white/5 border border-white/10 rounded-full font-semibold text-slate-300 text-xs">
                                    {formatDurationHM(item.durationMinutes)}
                                </span>
                            </div>
                        );
                    }

                    const isCollapsed = collapsedTurns[item.sessionNumber];

                    return (
                        <div key={item.sessionNumber} className="theme-card overflow-hidden">
                            {/* Session Header */}
                            <div
                                onClick={() => toggleTurnCollapse(item.sessionNumber)}
                                className="p-3.5 flex items-center justify-between cursor-pointer select-none hover:bg-white/5 transition-colors"
                            >
                                <div className="flex items-center gap-2">
                                    <span className="text-xs font-bold uppercase tracking-wider text-slate-300">
                                        {t('shift')} {item.sessionNumber}
                                    </span>
                                </div>

                                <div className="flex items-center gap-2">
                                    {item.durationMinutes !== null && (
                                        <span className="px-3 py-1 bg-blue-500/15 border border-blue-400/20 text-blue-300 rounded-full text-xs font-semibold">
                                            {formatDurationHM(item.durationMinutes)}
                                        </span>
                                    )}
                                    {item.inEntry && !item.outEntry && (
                                        <span className="px-2.5 py-0.5 bg-amber-500/15 border border-amber-400/20 text-amber-300 rounded-full text-[11px] font-medium animate-pulse">
                                            {t('in_progress')}
                                        </span>
                                    )}
                                    <button className="text-slate-400">
                                        {isCollapsed ? <ChevronDown size={18} /> : <ChevronUp size={18} />}
                                    </button>
                                </div>
                            </div>

                            {/* Session Punches */}
                            {!isCollapsed && (
                                <div className="px-3 pb-3 pt-1 space-y-2 border-t border-white/5">
                                    {/* Entry Punch */}
                                    {item.inEntry && (
                                        <div className="flex items-center justify-between py-1.5 px-1">
                                            <div className="flex items-center gap-2">
                                                <button
                                                    type="button"
                                                    onClick={() => setEditingTimePicker({ id: item.inEntry.id, time: item.inEntry.time, label: formatPunchType(item.inEntry.type, lang, t('entry')) })}
                                                    className="text-base font-semibold text-white tracking-tight px-2 py-1 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 active:scale-95 transition-all cursor-pointer select-none"
                                                    title={t('select_time')}
                                                >
                                                    {item.inEntry.time}
                                                </button>
                                                <span className="text-xs text-slate-400">
                                                    · {formatPunchType(item.inEntry.type, lang, t('entry'))}
                                                </span>
                                            </div>

                                            <div className="flex items-center gap-2">
                                                {item.inEntry.photo ? (
                                                    <OfflinePhoto
                                                        src={item.inEntry.photo}
                                                        alt="Punch"
                                                        className="w-7 h-7 rounded-lg object-cover cursor-pointer border border-white/20 active:scale-95 transition-transform"
                                                        onClick={() => setSelectedImage(item.inEntry.photo)}
                                                    />
                                                ) : (
                                                    <button 
                                                        type="button"
                                                        onClick={() => openCamera(item.inEntry.id)}
                                                        disabled={processingPhoto}
                                                        className="w-7 h-7 rounded-lg bg-white/5 hover:bg-white/10 active:scale-95 flex items-center justify-center text-slate-400 hover:text-white border border-white/10 cursor-pointer transition-all disabled:opacity-40"
                                                        title={t('take_photo')}
                                                        aria-label={t('take_photo')}
                                                    >
                                                        <Camera size={13} />
                                                    </button>
                                                )}

                                                <button
                                                    onClick={() => confirmDelete(item.inEntry.id)}
                                                    className="p-1 text-red-400/60 hover:text-red-400 transition-colors"
                                                    title={t("Delete punch")}
                                                >
                                                    <Trash2 size={15} />
                                                </button>
                                            </div>
                                        </div>
                                    )}

                                    {/* Exit Punch */}
                                    {item.outEntry && (
                                        <div className="flex items-center justify-between py-1.5 px-1 border-t border-white/5 pt-2">
                                            <div className="flex items-center gap-2">
                                                <button
                                                    type="button"
                                                    onClick={() => setEditingTimePicker({ id: item.outEntry.id, time: item.outEntry.time, label: formatPunchType(item.outEntry.type, lang, t('exit')) })}
                                                    className="text-base font-semibold text-white tracking-tight px-2 py-1 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 active:scale-95 transition-all cursor-pointer select-none"
                                                    title={t('select_time')}
                                                >
                                                    {item.outEntry.time}
                                                </button>
                                                <span className="text-xs text-slate-400">
                                                    · {formatPunchType(item.outEntry.type, lang, t('exit'))}
                                                </span>
                                            </div>

                                            <div className="flex items-center gap-2">
                                                {item.outEntry.photo ? (
                                                    <OfflinePhoto
                                                        src={item.outEntry.photo}
                                                        alt="Punch"
                                                        className="w-7 h-7 rounded-lg object-cover cursor-pointer border border-white/20 active:scale-95 transition-transform"
                                                        onClick={() => setSelectedImage(item.outEntry.photo)}
                                                    />
                                                ) : (
                                                    <button 
                                                        type="button"
                                                        onClick={() => openCamera(item.outEntry.id)}
                                                        disabled={processingPhoto}
                                                        className="w-7 h-7 rounded-lg bg-white/5 hover:bg-white/10 active:scale-95 flex items-center justify-center text-slate-400 hover:text-white border border-white/10 cursor-pointer transition-all disabled:opacity-40"
                                                        title={t('take_photo')}
                                                        aria-label={t('take_photo')}
                                                    >
                                                        <Camera size={13} />
                                                    </button>
                                                )}

                                                <button
                                                    onClick={() => confirmDelete(item.outEntry.id)}
                                                    className="p-1 text-red-400/60 hover:text-red-400 transition-colors"
                                                    title={t("Delete punch")}
                                                >
                                                    <Trash2 size={15} />
                                                </button>
                                            </div>
                                        </div>
                                    )}
                                </div>
                            )}
                        </div>
                    );
                })}

                {record.entries?.length === 0 && (
                    <div className="text-center py-8 text-slate-500 text-sm theme-card">
                        {t('no_records_today')}
                    </div>
                )}
            </div>

            {/* Daily Note Card */}
            <div className="theme-card p-3.5">
                <textarea
                    value={record.note || ''}
                    onChange={(e) => updateNote(e.target.value)}
                    className="w-full bg-transparent border-none focus:ring-0 text-sm text-slate-300 outline-none resize-none placeholder:text-slate-500"
                    placeholder={t('note_placeholder')}
                    rows={2}
                />
            </div>

            {/* Delete Confirmation Modal */}
            {scheduleDialogOpen && createPortal(
                <div className="fixed inset-0 z-[300] flex items-center justify-center bg-black/75 p-6 backdrop-blur-md" onClick={() => setScheduleDialogOpen(false)}>
                    <div role="dialog" aria-modal="true" aria-labelledby="schedule-dialog-title" aria-describedby="schedule-dialog-description" onClick={event => event.stopPropagation()} className="theme-card w-full max-w-sm p-6 shadow-2xl">
                        <div className="flex items-start justify-between gap-4">
                            <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-white/10 bg-white/10 text-blue-200"><CalendarDays size={23} /></div>
                            <button ref={scheduleCloseRef} type="button" onClick={() => setScheduleDialogOpen(false)} aria-label={t('close_label')} className="rounded-full bg-white/5 p-2 text-slate-300 hover:bg-white/10 hover:text-white"><X size={18} /></button>
                        </div>
                        <h2 id="schedule-dialog-title" className="mt-5 text-lg font-semibold text-white">{t(scheduleStatus === 'conflict' ? 'schedule_conflict_title' : 'schedule_required_title')}</h2>
                        <p id="schedule-dialog-description" className="mt-2 text-sm leading-relaxed text-slate-300">{t(scheduleStatus === 'conflict' ? 'schedule_conflict' : 'schedule_required')}</p>
                        <p className="mt-4 rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-sm text-slate-200">{activeDate.toLocaleDateString(lang === 'pt' ? 'pt-BR' : lang === 'fa' ? 'fa-IR' : 'en-US', { day: 'numeric', month: 'long', year: 'numeric' })}</p>
                        <Link to="/settings" onClick={() => setScheduleDialogOpen(false)} className="theme-action-btn mt-5 w-full py-3 text-sm">{t('schedule_open_settings')}</Link>
                        <button type="button" onClick={() => setScheduleDialogOpen(false)} className="mt-2 w-full rounded-full py-3 text-sm font-medium text-slate-300 hover:bg-white/5">{t('close_label')}</button>
                    </div>
                </div>, document.body
            )}

            {isDeleteModalOpen && createPortal(
                <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/80 backdrop-blur-md">
                    <div className="theme-card p-5 w-full max-w-xs space-y-4 shadow-2xl">
                        <div className="flex justify-between items-center">
                            <h3 className="text-base font-semibold text-white">{t('delete_modal_title')}</h3>
                            <button onClick={() => setIsDeleteModalOpen(false)} className="text-slate-400 hover:text-white">
                                <X size={18} />
                            </button>
                        </div>
                        <p className="text-xs text-slate-300">{t('delete_modal_desc')}</p>
                        <div className="flex gap-2 pt-2">
                            <button
                                onClick={() => setIsDeleteModalOpen(false)}
                                className="flex-1 py-2 rounded-xl text-xs bg-white/10 text-slate-300 hover:bg-white/15"
                            >
                                {t('cancel')}
                            </button>
                            <button
                                onClick={executeDelete}
                                className="flex-1 py-2 rounded-xl text-xs bg-red-500 hover:bg-red-600 text-white font-semibold"
                            >
                                {t('delete')}
                            </button>
                        </div>
                    </div>
                </div>, document.body
            )}

            {/* Photo Zoom Modal */}
            {selectedImage && createPortal(
                <div 
                    onClick={() => setSelectedImage(null)}
                    className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/90 backdrop-blur-lg cursor-pointer"
                >
                    <div className="relative max-w-sm max-h-[80vh] overflow-hidden rounded-3xl border border-white/20 shadow-2xl">
                        <OfflinePhoto src={selectedImage} alt="Expanded punch" className="w-full h-auto object-contain max-h-[75vh]" />
                        <button
                            onClick={() => setSelectedImage(null)}
                            className="absolute top-3 right-3 p-2 bg-black/60 rounded-full text-white"
                        >
                            <X size={18} />
                        </button>
                    </div>
                </div>, document.body
            )}

            <input ref={cameraInputRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={handleCameraFile} />

            {/* iOS Action-Sheet Style Time Picker Modal */}
            <IosTimePickerModal
                isOpen={!!editingTimePicker}
                initialTime={editingTimePicker?.time || '08:00'}
                title={editingTimePicker?.label ? `${t('select_time')} · ${editingTimePicker.label}` : undefined}
                onConfirm={(newTime) => {
                    if (editingTimePicker?.id) {
                        updateEntry(editingTimePicker.id, 'time', newTime);
                    }
                }}
                onClose={() => setEditingTimePicker(null)}
            />

        </div>
    );
};
