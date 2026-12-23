/**
 * Like `Promise.all(items.map(worker))`, for CPU-bound workers over long lists. At most `concurrency` workers run
 * at once, and after `sliceMs` of work the event loop gets a turn, so timers and socket reads are not held up
 * until the whole list is done. Short lists finish without yielding. Results keep the order of `items`.
 */
export declare const mapYielding: <T, R>(items: readonly T[], worker: (item: T) => Promise<R>, { concurrency, sliceMs }?: {
    concurrency?: number | undefined;
    sliceMs?: number | undefined;
}) => Promise<R[]>;
