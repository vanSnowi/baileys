import type { LIDMappingStore } from '../Signal/lid-mapping.js';
import type { BaileysEventEmitter, BusinessAgent, BusinessAgentUpdate, ChatAssignmentUpdate, ChatMutation, Contact, LTHashState } from '../Types/index.js';
type Directory = NonNullable<LTHashState['chatAssignments']>;
type StoredAgent = Directory['agents'][number];
type Mapping = Pick<LIDMappingStore, 'getLIDForPN' | 'getPNForLID'>;
export type AssignmentUpdate = BusinessAgentUpdate | ChatAssignmentUpdate;
export declare const agentIdOf: (agent: string | BusinessAgent) => string;
export declare const chatJid: (jid: string) => string | undefined;
export declare const alternateChat: (jid: string, mapping: Mapping) => Promise<string | null>;
export declare const assignedAgent: (chats: Directory["chats"], jid: string, mapping: Mapping) => Promise<string | undefined>;
export declare const assignedChats: (chats: Directory["chats"], agentId: string, mapping: Mapping) => Promise<string[]>;
export declare const describeAgent: (agent: StoredAgent, me?: Contact) => BusinessAgent;
export declare const parseAssignment: (mutation: ChatMutation, me?: Contact) => AssignmentUpdate | undefined;
export declare const emitAssignmentUpdate: (ev: BaileysEventEmitter, update: AssignmentUpdate) => void;
/** A snapshot lists only what exists, so report what is gone once the sync that used it has finished. */
export declare const missingAfterSnapshot: (previous: Directory | undefined, next: Directory | undefined, updates: AssignmentUpdate[], mapping: Mapping, me?: Contact) => Promise<AssignmentUpdate[]>;
/** Build a new value before committing the collection so a failed write leaves the previous state intact. */
export declare const applyAssignments: (previous: Directory | undefined, mutations: ChatMutation[], mapping: Mapping, me?: Contact, historical?: number) => Promise<{
    agents: Omit<BusinessAgent, "isMe">[];
    chats: {
        [x: string]: string;
    };
    updates: AssignmentUpdate[];
}>;
export {};
