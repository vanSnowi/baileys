export declare const makeMutex: () => {
    mutex<T>(code: () => Promise<T> | T): Promise<T>;
};
export type Mutex = ReturnType<typeof makeMutex>;
export type KeyedMutex = {
    /** Run `task` after earlier tasks with the same key, and after any earlier unkeyed call. */
    mutex<T>(key: string, task: () => Promise<T> | T): Promise<T>;
    /**
     * @deprecated Pass a key, or use `exclusive(task)` for work that must wait for every key,
     * the single-lock behavior these mutexes had before 7.1.0.
     */
    mutex<T>(task: () => Promise<T> | T): Promise<T>;
    /**
     * Run `task` after every earlier task, keyed or not; tasks that arrive later wait for it.
     * Use it to drain in-flight work, e.g. flushing buffered events before a socket ends.
     */
    exclusive<T>(task: () => Promise<T> | T): Promise<T>;
};
export declare const makeKeyedMutex: () => KeyedMutex;
