import { browser } from 'wxt/browser';
import { t } from '@/entrypoints/utils/i18n';

interface ManualClaimButtonProps {
    isSearching: boolean;
    // No task is on, so a run would do nothing.
    isDisabled: boolean;
}

// "Get rewards" starts a run; while one is running it flips to "Stop searches".
// The background owns the run state, so this button is purely controlled: it
// sends the request and lets the state come back through storage — a local
// optimistic flip could disagree with a run that never actually started (a
// daily-set-only run makes no searches).
function ManualClaimButton({ isSearching, isDisabled }: ManualClaimButtonProps) {
    function handleClick() {
        browser.runtime.sendMessage({ action: isSearching ? 'stop' : 'popup' });
    }

    return (
        <button id="button" className={`primary-action${isSearching ? ' primary-action--stop' : ''}`} onClick={handleClick}
                disabled={isDisabled && !isSearching}>
            {isSearching ? t('stopSearchesButton') : t('getRewardsButton')}
        </button>
    );
}

export default ManualClaimButton;
