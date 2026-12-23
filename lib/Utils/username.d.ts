import type { GroupMetadata, UsernameUpdate, WAMessageKey } from '../Types/index.js';
export type UsernameValidationError = 'INVALID_CHARACTER' | 'INVALID_LENGTH' | 'INVALID_NO_LETTERS' | 'INVALID_PERIODS' | 'INVALID_DOMAIN_SUFFIX' | 'INVALID_WWW_PREFIX' | 'INVALID_WORD';
/** Checks a username the way WhatsApp Web does before it is sent. Returns the first rule it breaks, if any */
export declare const validateUsername: (username: string) => UsernameValidationError | undefined;
/** Whether a string has the shape of a username key (the optional PIN others need to find you by username) */
export declare const isUsernameKey: (key: string) => boolean;
/** Usernames are shown as `@name` but sent and received without the `@` (WAWebUsernameTypes.asUsername) */
export declare const normalizeUsername: (username: string) => string;
/** Usernames a message key carries, keyed by the LID when the key has one */
export declare const getMessageKeyUsernames: (key: WAMessageKey) => UsernameUpdate[];
/** Usernames in group metadata: creator, subject and description owners, and participants (WAWebLidMappingUsernameLearnUtils) */
export declare const getGroupMetadataUsernames: (metadata: GroupMetadata) => UsernameUpdate[];
