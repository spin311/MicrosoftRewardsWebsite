export type RunHint = 'noTasks' | 'signIn';

interface RunHintInputs {
    isLoaded: boolean;
    isSearching: boolean;
    hasTaskOn: boolean;
    hasSearchesOn: boolean;
    // Finished search runs on this computer.
    completedRuns: number;
}

// The line under the button. Signed out, searches run normally but earn nothing,
// so people are told until one run has finished.
export function chooseRunHint({ isLoaded, isSearching, hasTaskOn, hasSearchesOn, completedRuns }: RunHintInputs): RunHint | null {
    if (!isLoaded || isSearching) return null;
    if (!hasTaskOn) return 'noTasks';
    return hasSearchesOn && completedRuns === 0 ? 'signIn' : null;
}
