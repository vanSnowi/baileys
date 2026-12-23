import type { IncomingMessage } from 'http';
import type { Agent } from 'https';
import { Readable } from 'stream';
import type { HttpRequestOptions } from '../Types/index.js';
/** fetch's redirect statuses; a 304 with a Location is not a redirect */
export declare const REDIRECT_STATUSES: ReadonlySet<number>;
/** The part of an undici Dispatcher used here */
type Dispatcher = {
    request(options: {
        origin: string;
        path: string;
        method: string;
        headers: Record<string, string>;
        body?: string | Uint8Array | Readable;
        signal?: AbortSignal;
        headersTimeout?: number;
        bodyTimeout?: number;
    }): Promise<{
        statusCode: number;
        headers: Record<string, string | string[] | undefined>;
        body: Readable;
    }>;
};
export type RawRequest = {
    method: string;
    headers: Record<string, string>;
    body?: string | Uint8Array | Readable;
    signal?: AbortSignal;
};
export type RawResponse = {
    status: number;
    headers: Record<string, string | string[] | undefined>;
    body: Readable;
};
export declare const isFetchDispatcher: (agent: unknown) => boolean;
/**
 * The dispatcher the app installed with undici's setGlobalDispatcher(), for example a ProxyAgent.
 * The plain Agent that Node installs on first fetch does not count.
 */
export declare const getCustomGlobalDispatcher: () => unknown;
/** Throws for a dispatcher that would let requests skip the proxy it was created with */
export declare function assertUsableDispatcher(dispatcher: unknown): asserts dispatcher is Dispatcher;
/** Same for `agent`: a ProxyAgent imported from 'undici' on Bun is neither a Node agent nor a working dispatcher */
export declare const assertUsableAgent: (agent: unknown) => void;
/** One request through a Node http(s) Agent, which fetch does not accept */
export declare const requestWithAgent: (url: URL, agent: Agent, { method, headers, body, signal }: RawRequest) => Promise<IncomingMessage>;
/** One request through an undici dispatcher, without going through fetch */
export declare const requestWithDispatcher: (url: URL, dispatcher: unknown, { method, headers, body, signal, idleTimeoutMs }: RawRequest & {
    idleTimeoutMs?: number;
}) => Promise<RawResponse>;
/**
 * fetch() that also sends the request through `agent`, a Node http(s) Agent, on every runtime,
 * and through `dispatcher` on Bun, whose fetch ignores it without an error.
 */
export declare const httpFetch: (input: string | URL, { agent, dispatcher: givenDispatcher, ...init }?: HttpRequestOptions) => Promise<Response>;
export {};
