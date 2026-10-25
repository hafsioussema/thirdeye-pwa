import { describe, expect, it, vi } from 'vitest';
import { emit, EventName, on } from './bus';

describe('event bus', () => {
  it('calls handlers synchronously in registration order', () => {
    const calls: string[] = [];
    const removeFirst = on(EventName.JOB_PUBLISHED, () => calls.push('first'));
    const removeSecond = on(EventName.JOB_PUBLISHED, () => calls.push('second'));

    emit(EventName.JOB_PUBLISHED, { id: 'job-1' });

    expect(calls).toEqual(['first', 'second']);
    removeFirst();
    removeSecond();
  });

  it('isolates and logs a handler error so later handlers still run', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const calls: string[] = [];
    const removeThrowing = on(EventName.RATING_SUBMITTED, () => {
      throw new Error('broken handler');
    });
    const removeHealthy = on(EventName.RATING_SUBMITTED, () => calls.push('healthy'));

    emit(EventName.RATING_SUBMITTED, { id: 'rating-1' });

    expect(calls).toEqual(['healthy']);
    expect(error).toHaveBeenCalledWith('Event handler failed', expect.objectContaining({ name: EventName.RATING_SUBMITTED }));
    removeThrowing();
    removeHealthy();
    error.mockRestore();
  });
});
