import { proto } from 'protococktail';
import type { EventResponseOptions, PollVoteOptions } from '../Types/index.js';
import { type BinaryNodeAttributes } from '../WABinary/index.js';
import { type AddonJidPair } from './message-secret-crypto.js';
/**
 * Build an encrypted poll vote. `sendMessage` with `pollVote` does this for you, and
 * finds the poll's secret and the JIDs.
 */
export declare const buildPollVoteMessage: ({ key, selectedOptions }: Pick<PollVoteOptions, "key" | "selectedOptions">, messageSecret: Uint8Array, jids: AddonJidPair) => proto.IMessage;
/**
 * Build an encrypted answer to an event. `sendMessage` with `eventResponse` does this
 * for you, and finds the event's secret and the JIDs.
 */
export declare const buildEventResponseMessage: ({ key, response, extraGuestCount }: Pick<EventResponseOptions, "key" | "response" | "extraGuestCount">, messageSecret: Uint8Array, jids: AddonJidPair) => proto.IMessage;
/**
 * The `<meta>` attributes of a vote or an event answer. Read from the message itself, so
 * a retry that resends the stored message is marked like the first send.
 */
export declare const getAddonMetaAttrs: (message: proto.IMessage | null | undefined) => BinaryNodeAttributes | undefined;
