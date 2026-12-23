import { proto } from 'protococktail';
import type { WAMessageKey } from '../Types/index.js';
import { type BinaryNode } from '../WABinary/index.js';
/** WAWebScheduledMsgConstants.SCHEDULED_MSG_REVEAL_KEY_RETENTION_DAYS, in seconds */
export declare const SCHEDULED_MESSAGE_RETENTION_SECONDS: number;
/** `<meta type="scheduled_message">` on a message stanza */
export type ScheduledMessageMeta = {
    /** when the message is scheduled to go out, in unix seconds */
    scheduledTimestamp: number;
    revealKeyId: string;
    /** the 32-byte reveal key. Only sent for messages you scheduled from your phone */
    revealKey?: Uint8Array;
};
/**
 * Reads `<meta type="scheduled_message" st><key rkid>32 bytes</key></meta>` from a message stanza.
 * Follows the deliver parser in WASmaxMessageDeliverRegularRPC: the key must be exactly 32 raw bytes.
 */
export declare const parseScheduledMessageMeta: (stanza: BinaryNode) => ScheduledMessageMeta | undefined;
/** Decodes the `rk` of a reveal notification, which is URL-safe base64 (WAWebScheduledMsgRevealNotificationHandler) */
export declare const decodeScheduledMessageRevealKey: (rk: string) => Uint8Array | undefined;
/**
 * Decrypts a scheduled message (`conditionalRevealMessage`) with its 32-byte reveal key.
 *
 * Mirrors WA Web: AES-256-GCM with a 12-byte IV and no additional data (WAWebScheduledMsgCrypto).
 * The decrypted message is unwrapped from `associatedChildMessage` keeping its `messageContextInfo`
 * (WAWebScheduledMsgDecryptInnerProto), and gets the outer message's `messageSecret` when it has none
 * (WAWebConditionalRevealPreProcessor), so reactions, poll votes and edits on it can be decrypted.
 *
 * @param outerMessageSecret `messageContextInfo.messageSecret` of the message that carried the
 * `conditionalRevealMessage`
 */
export declare const decryptConditionalRevealMessage: (message: proto.Message.IConditionalRevealMessage, revealKey: Uint8Array, outerMessageSecret?: Uint8Array | null) => proto.IMessage;
/** A scheduled message whose reveal key has not arrived yet, kept in `scheduledMessageCache` */
export type PendingScheduledMessage = {
    key: WAMessageKey;
    pushName?: string | null;
    verifiedBizName?: string | null;
    /** base64 */
    encIv: string;
    /** base64 */
    encPayload: string;
    /** base64 */
    outerMessageSecret?: string;
    /** base64; only for messages you scheduled from your phone */
    revealKey?: string;
    scheduledTimestamp: number;
};
export declare const pendingScheduledMessageCacheKey: (revealKeyId: string) => string;
export declare const orphanRevealKeyCacheKey: (revealKeyId: string) => string;
/** maps the ID of a scheduled message you sent to its reveal key ID, kept in `scheduledMessageCache` */
export declare const sentScheduledMessageCacheKey: (chatJid: string, messageId: string) => string;
/** marks a scheduled message unscheduled while its reveal may still be on the way */
export declare const cancelledScheduledMessageCacheKey: (revealKeyId: string) => string;
/** WA Web's NACK code when a chat already has as many scheduled messages as the server allows */
export declare const SCHEDULED_MESSAGE_LIMIT_NACK_CODE = 419;
/**
 * Why a message can't be scheduled, or undefined when it can.
 * WA Web schedules text (WAWebSendScheduledMsgAction.sendScheduledTextMsgToChat) and a single image or
 * video that is not view once (sendScheduledMediaMsgToChat, SCHEDULABLE_MEDIA_TYPES)
 */
export declare const getUnschedulableReason: (message: proto.IMessage | null | undefined) => string | undefined;
/**
 * Wraps a message for scheduling, as WAWebScheduledMsgSenderJob.prepareScheduledMessage does:
 * a random 32-byte reveal key and a UUID reveal key ID, the message (with a `messageSecret`, made
 * if it has none) encrypted with AES-256-GCM, and an outer `conditionalRevealMessage` carrying the
 * same `messageSecret`
 */
export declare const encryptScheduledMessage: (message: proto.IMessage) => {
    revealKey: Uint8Array<ArrayBuffer>;
    revealKeyId: `${string}-${string}-${string}-${string}-${string}`;
    encIv: Uint8Array<ArrayBuffer>;
    encPayload: Uint8Array<ArrayBuffer>;
    messageSecret: Uint8Array<ArrayBufferLike>;
    wrapped: proto.IMessage;
};
/**
 * `<meta type="scheduled_message">` for a send: `st` and the key for scheduling
 * (WASmaxOutMessagePublishMetaScheduledMessageMixin), only the key ID for unscheduling
 * (WASmaxOutMessagePublishMetaUnscheduleMessageMixin)
 */
export declare const buildScheduledMessageMetaNode: (revealKeyId: string, schedule?: {
    scheduledTimestamp: number;
    revealKey: Uint8Array;
}) => BinaryNode;
