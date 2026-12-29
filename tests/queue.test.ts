import { describe, it, expect } from 'vitest';
import { createQueue } from '../src/background/queue';

describe('createQueue', () => {
  it('does not start a task until the previous one ends', async () => {
    const enqueue = createQueue();
    const log: string[] = [];
    const task = (name: string, ms: number) => async () => {
      log.push(`${name} start`);
      await new Promise((resolve) => setTimeout(resolve, ms));
      log.push(`${name} end`);
    };
    await Promise.all([enqueue(task('a', 10)), enqueue(task('b', 0))]);
    expect(log).toEqual(['a start', 'a end', 'b start', 'b end']);
  });

  it('reports a failure and keeps going', async () => {
    const enqueue = createQueue();
    const failed = enqueue(() => Promise.reject(new Error('no')));
    const next = enqueue(async () => 'ok');
    await expect(failed).rejects.toThrow('no');
    await expect(next).resolves.toBe('ok');
  });
});
