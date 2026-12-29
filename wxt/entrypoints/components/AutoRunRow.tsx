import { useEffect, useId, useRef, useState } from 'react';
import { useStorage } from '@/entrypoints/hooks/useStorage';
import { StorageValues } from '@/entrypoints/enums/storageValues';
import { DEFAULTS } from '@/entrypoints/utils/settings';
import { isAutoRunWindowValid } from '@/entrypoints/utils/autoRunWindow';
import { t } from '@/entrypoints/utils/i18n';
import Icon from './Icon';

// The "Run automatically" row. The clock button opens a floating panel with the
// optional local time window. It floats instead of adding a row: with the search
// progress panel the popup is already at ~593 of Chrome's 600px.
export default function AutoRunRow() {
    const [autoRun, setAutoRun] = useStorage<boolean>('autoRun', DEFAULTS.autoRun, StorageValues.SYNC);
    const [start, setStart] = useStorage<string>('autoRunStart', DEFAULTS.autoRunStart, StorageValues.SYNC);
    const [end, setEnd] = useStorage<string>('autoRunEnd', DEFAULTS.autoRunEnd, StorageValues.SYNC);
    const [isOpen, setIsOpen] = useState(false);
    const wrapperRef = useRef<HTMLDivElement>(null);
    const triggerRef = useRef<HTMLButtonElement>(null);
    const panelId = useId();
    const isValid = isAutoRunWindowValid(start, end);

    useEffect(() => {
        if (!isOpen) return;
        const isInside = (target: EventTarget | null): boolean =>
            target instanceof Node && (wrapperRef.current?.contains(target) ?? false);
        function closeIfOutside(event: Event): void {
            if (!isInside(event.target)) setIsOpen(false);
        }
        function handleKeyDown(event: KeyboardEvent): void {
            if (event.key !== 'Escape') return;
            setIsOpen(false);
            const focused = document.activeElement;
            if (!focused || focused === document.body || isInside(focused)) triggerRef.current?.focus();
        }
        // focusin, not blur: a click on a time field can move focus to nothing,
        // and that must not close the panel.
        document.addEventListener('pointerdown', closeIfOutside);
        document.addEventListener('focusin', closeIfOutside);
        document.addEventListener('keydown', handleKeyDown);
        return () => {
            document.removeEventListener('pointerdown', closeIfOutside);
            document.removeEventListener('focusin', closeIfOutside);
            document.removeEventListener('keydown', handleKeyDown);
        };
    }, [isOpen]);

    return (
        <div className="row auto-run-row" ref={wrapperRef}>
            <span className="row-label">
                <label htmlFor="autoRun">{t('autoRunLabel')}</label>
            </span>
            <span className="auto-run-controls">
                <button
                    ref={triggerRef}
                    type="button"
                    className="window-trigger"
                    title={t('autoRunWindowLabel')}
                    aria-label={t('autoRunWindowLabel')}
                    aria-expanded={isOpen}
                    aria-controls={panelId}
                    onClick={() => setIsOpen((wasOpen) => !wasOpen)}
                >
                    <Icon name="clock" size={15} />
                </button>
                <input
                    type="checkbox"
                    role="switch"
                    className="switch"
                    id="autoRun"
                    checked={autoRun}
                    onChange={(e) => setAutoRun(e.target.checked)}
                />
            </span>
            {/* Always rendered (hidden when closed) so aria-controls points at something. */}
            <div className="auto-run-window-panel" id={panelId} role="group" aria-label={t('autoRunWindowLabel')} hidden={!isOpen}>
                <p className="auto-run-window-title">{t('autoRunWindowLabel')}</p>
                <p className="auto-run-window-text">{t('autoRunInfo', t('getRewardsButton'))}</p>
                <p className="auto-run-window-text">{t('autoRunWindowInfo', t('getRewardsButton'))}</p>
                <div className="auto-run-window-times">
                    <label className="auto-run-window-field">
                        <span>{t('autoRunWindowFromLabel')}</span>
                        <input
                            type="time"
                            className="control time-input"
                            value={start}
                            step={60}
                            aria-invalid={!isValid}
                            onChange={(e) => {
                                if (e.target.value) setStart(e.target.value);
                            }}
                        />
                    </label>
                    <span className="auto-run-window-dash" aria-hidden="true">–</span>
                    <label className="auto-run-window-field">
                        <span>{t('autoRunWindowToLabel')}</span>
                        <input
                            type="time"
                            className="control time-input"
                            value={end}
                            step={60}
                            aria-invalid={!isValid}
                            onChange={(e) => {
                                if (e.target.value) setEnd(e.target.value);
                            }}
                        />
                    </label>
                </div>
                {!isValid && (
                    <p className="field-warning auto-run-window-warning" role="status">
                        {t('autoRunWindowInvalid')}
                    </p>
                )}
            </div>
        </div>
    );
}
