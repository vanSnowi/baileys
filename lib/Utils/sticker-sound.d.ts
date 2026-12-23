import type { WAMediaUpload, WAMessageContent } from '../Types/index.js';
/** WA Web never attaches a sound in channels, statuses or bot chats (WAWebSoundStickerUtils.canCarryStickerAudio) */
export declare const canCarryStickerSound: (jid: string | undefined) => boolean;
/** Reads a sticker's sound and checks the limits past which WhatsApp Web would drop it */
export declare const readStickerSound: (sound: WAMediaUpload, opts?: RequestInit) => Promise<{
    audio: Buffer<ArrayBuffer>;
    mimetype: string;
    seconds: number;
}>;
/** Wraps a sticker that has a sound in `audioStickerMessage`, as WAWebE2EProtoGenerator does */
export declare const wrapSoundSticker: (content: WAMessageContent) => WAMessageContent;
