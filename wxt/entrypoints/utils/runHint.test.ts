// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { chooseRunHint } from './runHint';

const IDLE = { isLoaded: true, isSearching: false, hasTaskOn: true, hasSearchesOn: true, completedRuns: 0 };

describe('chooseRunHint', () => {
  it('asks to turn a task on when the button would do nothing', () => {
    expect(chooseRunHint({ ...IDLE, hasTaskOn: false, completedRuns: 8 })).toBe('noTasks');
  });

  it('says to sign in until the first run has finished', () => {
    expect(chooseRunHint(IDLE)).toBe('signIn');
    expect(chooseRunHint({ ...IDLE, completedRuns: 1 })).toBeNull();
  });

  it('does not ask people who only use the dashboard tasks, whose runs are not counted', () => {
    expect(chooseRunHint({ ...IDLE, hasSearchesOn: false })).toBeNull();
  });

  it('shows nothing during a run or before the state has loaded', () => {
    expect(chooseRunHint({ ...IDLE, isSearching: true, hasTaskOn: false })).toBeNull();
    expect(chooseRunHint({ ...IDLE, isLoaded: false })).toBeNull();
  });
});
