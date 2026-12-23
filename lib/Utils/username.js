import { isLidUser } from '../WABinary/index.js';
// Rules from WAWebUsernameValidationUtils.validateUsernameLocally. The length bounds are the
// defaults of the username_min_length and username_max_length AB props (WAWebABPropsConfigs).
const USERNAME_MIN_LENGTH = 3;
const USERNAME_MAX_LENGTH = 35;
const DOMAIN_SUFFIXES = [
    '.com',
    '.org',
    '.net',
    '.int',
    '.edu',
    '.gov',
    '.mil',
    '.arpa',
    '.html',
    '.htm',
    '.txt',
    '.xml'
];
const RESERVED_WORDS = ['whatsapp', 'instagram', 'facebook', 'oculus'];
// Default of the username_key_regex AB prop (WAWebUsernameTypes.isUsernameKey)
const USERNAME_KEY_REGEX = /^([0-9]{4}|[A-Z0-9]{6})$/;
/** Checks a username the way WhatsApp Web does before it is sent. Returns the first rule it breaks, if any */
export const validateUsername = (username) => {
    const lower = username.toLowerCase();
    if (!/^[a-zA-Z0-9_.]*$/.test(username)) {
        return 'INVALID_CHARACTER';
    }
    if (username.length < USERNAME_MIN_LENGTH || username.length > USERNAME_MAX_LENGTH) {
        return 'INVALID_LENGTH';
    }
    if (!/[a-zA-Z]/.test(username)) {
        return 'INVALID_NO_LETTERS';
    }
    if (username.startsWith('.') || username.endsWith('.') || username.includes('..')) {
        return 'INVALID_PERIODS';
    }
    if (lower.startsWith('www.')) {
        return 'INVALID_WWW_PREFIX';
    }
    if (DOMAIN_SUFFIXES.some(suffix => lower.endsWith(suffix))) {
        return 'INVALID_DOMAIN_SUFFIX';
    }
    if (RESERVED_WORDS.some(word => lower.includes(word))) {
        return 'INVALID_WORD';
    }
};
/** Whether a string has the shape of a username key (the optional PIN others need to find you by username) */
export const isUsernameKey = (key) => USERNAME_KEY_REGEX.test(key);
/** Usernames are shown as `@name` but sent and received without the `@` (WAWebUsernameTypes.asUsername) */
export const normalizeUsername = (username) => (username.startsWith('@') ? username.slice(1) : username);
const preferLid = (jid, alt) => isLidUser(alt ?? undefined) ? alt : jid;
/** Usernames a message key carries, keyed by the LID when the key has one */
export const getMessageKeyUsernames = (key) => [
    { id: preferLid(key.remoteJid, key.remoteJidAlt), username: key.remoteJidUsername },
    { id: preferLid(key.participant, key.participantAlt), username: key.participantUsername }
];
/** Usernames in group metadata: creator, subject and description owners, and participants (WAWebLidMappingUsernameLearnUtils) */
export const getGroupMetadataUsernames = (metadata) => [
    { id: metadata.owner, username: metadata.ownerUsername },
    { id: metadata.subjectOwner, username: metadata.subjectOwnerUsername },
    { id: metadata.descOwner, username: metadata.descOwnerUsername },
    ...metadata.participants.map(({ id, lid, username }) => ({ id: preferLid(id, lid), username }))
];
