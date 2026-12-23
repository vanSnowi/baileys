import { proto } from 'protococktail';
import type { ChatMutation, LTHashState, SignalKeyStore, WAPatchName } from '../Types/index.js';
import { type ChatMutationMap } from './chat-utils.js';
type FetchKeys = (ids: string[]) => Promise<Record<string, proto.Message.IAppStateSyncKeyData>>;
type AppStatePage = {
    snapshot?: proto.ISyncdSnapshot;
    patches: proto.ISyncdPatch[];
};
/**
 * How many versions of one app-state sync key id are kept.
 *
 * A key id is only the sharing device id and an epoch, and WhatsApp can share
 * two different keys under the same id. Records encrypted with either key can
 * stay live in a collection, so overwriting the older key makes those records
 * undecryptable and the whole snapshot fails with "decryption failed".
 * The key received last stays under the plain id; the key it replaced is kept
 * under `${id}.1`, `${id}.2`, ...
 */
export declare const MAX_APP_STATE_SYNC_KEY_VERSIONS = 4;
export declare const getAppStateSyncKeyVersionIds: (keyId: string) => string[];
/**
 * Stores a shared app-state sync key without losing a different key that was
 * stored earlier under the same id. Earlier keys go to `${id}.1` (replaced
 * most recently) through `${id}.3`; when all are used, the oldest is dropped.
 * Returns true when the key it replaced was kept.
 */
export declare const storeAppStateSyncKey: (keyStore: SignalKeyStore, keyId: string, keyData: proto.Message.IAppStateSyncKeyData) => Promise<boolean>;
export declare const applyAppStatePage: (name: WAPatchName, page: AppStatePage, initial: LTHashState, getKeys: FetchKeys, options: RequestInit, host: string | undefined, verification: {
    patch: boolean;
    snapshot: boolean;
}, minimumVersion?: number) => Promise<{
    state: {
        indexValueMap: {
            [indexMacBase64: string]: {
                valueMac: Uint8Array | Buffer;
            };
        };
        chatAssignments?: {
            complete: boolean;
            agents: Omit<import("../index.js").BusinessAgent, "isMe">[];
            chats: Record<string, string>;
        };
        version: number;
        hash: Buffer;
    };
    mutations: ChatMutationMap;
    assignments: ChatMutation[];
    historicalAssignments: number;
}>;
export {};
