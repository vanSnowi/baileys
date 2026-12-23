import { Boom } from '@hapi/boom';
import { expandAppStateKeys, generateContentMac, processAppStatePatch, processAppStateSnapshot } from 'baileys-core';
import { proto } from 'protococktail';
import { downloadExternalPatch, LTHashMismatchError } from './chat-utils.js';
import { toNumber } from './generics.js';
import { decodeSyncActionData } from './group-history-toggle.js';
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
export const MAX_APP_STATE_SYNC_KEY_VERSIONS = 4;
export const getAppStateSyncKeyVersionIds = (keyId) => {
    const ids = [keyId];
    for (let i = 1; i < MAX_APP_STATE_SYNC_KEY_VERSIONS; i++)
        ids.push(`${keyId}.${i}`);
    return ids;
};
const sameBytes = (a, b) => !!a?.length && !!b?.length && Buffer.compare(Buffer.from(a), Buffer.from(b)) === 0;
/**
 * Stores a shared app-state sync key without losing a different key that was
 * stored earlier under the same id. Earlier keys go to `${id}.1` (replaced
 * most recently) through `${id}.3`; when all are used, the oldest is dropped.
 * Returns true when the key it replaced was kept.
 */
export const storeAppStateSyncKey = async (keyStore, keyId, keyData) => {
    const ids = getAppStateSyncKeyVersionIds(keyId);
    const stored = await keyStore.get('app-state-sync-key', ids);
    const current = stored[keyId];
    const write = { [keyId]: keyData };
    const keep = !!current?.keyData?.length && !sameBytes(current.keyData, keyData.keyData);
    if (keep) {
        const earlier = [current];
        for (const id of ids.slice(1)) {
            const data = stored[id];
            if (data?.keyData?.length &&
                !sameBytes(data.keyData, keyData.keyData) &&
                !earlier.some(key => sameBytes(key.keyData, data.keyData))) {
                earlier.push(data);
            }
        }
        ids.slice(1).forEach((id, i) => {
            if (earlier[i] || stored[id])
                write[id] = earlier[i] ?? null;
        });
    }
    await keyStore.set({ 'app-state-sync-key': write });
    return keep;
};
const reconcileBatch = (batch, indexValueMap) => {
    for (const indexMac of batch.removedMacs()) {
        delete indexValueMap[Buffer.from(indexMac).toString('base64')];
    }
    const addedMacs = batch.addedMacs();
    for (const [index, valueMac] of addedMacs) {
        indexValueMap[index] = { valueMac };
    }
    return { version: Number(batch.version), hash: Buffer.from(batch.hash), indexValueMap };
};
export const applyAppStatePage = async (name, page, initial, getKeys, options, host, verification, minimumVersion = initial.version) => {
    const keyIds = new Set();
    const addKey = (keyId) => {
        if (keyId?.id?.length)
            keyIds.add(Buffer.from(keyId.id).toString('base64'));
    };
    if (page.snapshot) {
        if (verification.snapshot)
            addKey(page.snapshot.keyId);
        for (const record of page.snapshot.records ?? [])
            addKey(record.keyId);
    }
    const patches = await Promise.all(page.patches.map(async (patch) => {
        const mutations = patch.externalMutations
            ? [
                ...(patch.mutations ?? []),
                ...(await downloadExternalPatch(patch.externalMutations, options, host)).mutations
            ]
            : (patch.mutations ?? []);
        for (const mutation of mutations)
            addKey(mutation.record?.keyId);
        if (verification.patch)
            addKey(patch.keyId);
        return { ...patch, mutations };
    }));
    const ids = [...keyIds];
    const storedKeys = ids.length ? await getKeys(ids.flatMap(getAppStateSyncKeyVersionIds)) : {};
    // every stored version of each key id, the one received last first
    const candidates = new Map();
    for (const id of ids) {
        const versions = [];
        for (const versionId of getAppStateSyncKeyVersionIds(id)) {
            const bytes = storedKeys[versionId]?.keyData;
            if (bytes?.length && !versions.some(version => sameBytes(version, bytes)))
                versions.push(bytes);
        }
        if (versions.length)
            candidates.set(id, versions);
    }
    const valueMacKeys = new Map();
    const valueMacKeyOf = (bytes) => {
        let key = valueMacKeys.get(bytes);
        if (!key) {
            const expanded = expandAppStateKeys(bytes);
            try {
                key = Buffer.from(expanded.valueMacKey);
            }
            finally {
                expanded.free();
            }
            valueMacKeys.set(bytes, key);
        }
        return key;
    };
    // The processor takes one key per id. When an id has more than one stored
    // version, give it the version whose value MAC matches this batch's records.
    const keysFor = (records) => {
        const keys = new Map();
        for (const [id, versions] of candidates)
            keys.set(id, versions[0]);
        const resolved = new Set();
        for (const { record, operation } of records) {
            const keyId = record?.keyId?.id;
            const blob = record?.value?.blob;
            if (!keyId?.length || !blob || blob.length <= 32)
                continue;
            const id = Buffer.from(keyId).toString('base64');
            const versions = candidates.get(id);
            if (!versions || versions.length < 2 || resolved.has(id))
                continue;
            const content = Buffer.from(blob);
            const mac = content.subarray(-32);
            const opByte = operation === proto.SyncdMutation.SyncdOperation.REMOVE ? 2 : 1;
            const match = versions.find(bytes => sameBytes(generateContentMac(opByte, content.subarray(0, -32), keyId, valueMacKeyOf(bytes)), mac));
            if (match) {
                keys.set(id, match);
                resolved.add(id);
            }
        }
        return keys;
    };
    const mutations = Object.create(null);
    const assignments = [];
    let state = { ...initial, indexValueMap: { ...initial.indexValueMap } };
    let historicalAssignments = 0;
    const readActions = (batch, fresh, records) => {
        if (!fresh && name !== 'regular')
            return;
        const actions = batch.actions();
        // WASM returns the ordered actions without their operation, so the
        // patch records are the only source. If the counts ever diverge the
        // position mapping is ambiguous and a SET could be read as a REMOVE.
        if (records && records.length !== actions.length)
            throw new Boom('Ambiguous app-state mutation order');
        for (const [position, bytes] of actions.entries()) {
            const syncAction = decodeSyncActionData(bytes);
            const index = Buffer.from(syncAction.index ?? []).toString();
            const parts = JSON.parse(index);
            // Snapshot records carry no operation: a snapshot lists only what
            // exists, so every snapshot action is a SET.
            const operation = records?.[position]?.operation ?? proto.SyncdMutation.SyncdOperation.SET;
            if (name === 'regular' && (parts[0] === 'deviceAgent' || parts[0] === 'agentChatAssignment')) {
                // Do not collapse repeated SETs or let an ignored REMOVE mask a SET.
                assignments.push({ syncAction, index: parts, operation });
                if (!fresh)
                    historicalAssignments++;
            }
            else if (fresh) {
                mutations[index] = { syncAction, index: parts, operation };
            }
        }
    };
    const readBatch = (version, process, records) => {
        try {
            const batch = process();
            try {
                const next = reconcileBatch(batch, records ? state.indexValueMap : {});
                readActions(batch, next.version > minimumVersion, records);
                state = next;
            }
            finally {
                batch.free();
            }
        }
        catch (error) {
            if (error instanceof Error && error.name === 'AppStateKeyNotFound') {
                throw new Boom('app-state sync key is missing', { data: { isMissingKey: true } });
            }
            if (error instanceof Error && error.name === 'LTHashMismatchError') {
                throw new LTHashMismatchError(name, version);
            }
            throw error;
        }
    };
    if (page.snapshot) {
        const snapshot = page.snapshot;
        const keys = keysFor((snapshot.records ?? []).map(record => ({ record, operation: proto.SyncdMutation.SyncdOperation.SET })));
        readBatch(toNumber(snapshot.version?.version), () => processAppStateSnapshot(name, proto.SyncdSnapshot.encode(snapshot).finish(), keys, verification.snapshot));
    }
    for (const patch of patches) {
        const previousMacs = new Map();
        for (const mutation of patch.mutations) {
            const index = mutation.record?.index?.blob;
            if (!index)
                continue;
            const id = Buffer.from(index).toString('base64');
            const value = state.indexValueMap[id]?.valueMac;
            if (value)
                previousMacs.set(id, value);
        }
        const keys = keysFor(patch.mutations);
        readBatch(toNumber(patch.version?.version), () => processAppStatePatch(name, proto.SyncdPatch.encode(patch).finish(), BigInt(state.version), state.hash, keys, previousMacs, verification.patch), 
        // the processor skips mutations without a record, so it returns no action for them
        patch.mutations?.filter(({ record }) => record) ?? []);
    }
    return { state, mutations, assignments, historicalAssignments };
};
