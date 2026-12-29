/** Create a function that runs async tasks one at a time, in call order. */
export function createQueue(): <T>(task: () => Promise<T>) => Promise<T> {
  let last: Promise<unknown> = Promise.resolve();
  return (task) => {
    const run = last.then(task);
    // The caller handles a failure through `run`; it must not block later tasks
    last = run.catch(() => undefined);
    return run;
  };
}
