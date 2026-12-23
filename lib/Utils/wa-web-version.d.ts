import type { HttpRequestOptions } from '../Types/index.js';
export declare function requestWaWebVersion(options?: HttpRequestOptions): Promise<{
    response: Response;
    version?: [number, number, number];
}>;
