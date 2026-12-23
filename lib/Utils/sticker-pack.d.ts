import type { proto } from 'protococktail';
import type { MessageContentGenerationOptions, StickerPackOptions } from '../Types/index.js';
/** WA Web: WAWebStickerPackLimits.MAX_STICKERS_PER_PACK */
export declare const MAX_STICKERS_PER_PACK = 60;
/** WA Web drops a pack with more emojis than this (WAWebParseStickerPackMessageProto: 3 per sticker) */
export declare const MAX_STICKER_PACK_EMOJIS: number;
/** largest file WA Web unpacks from the pack's ZIP (WAWebMediaBoundedUnzip.STICKER_PACK_ZIP_LIMITS.maxEntryBytes) */
export declare const MAX_STICKER_PACK_ENTRY_BYTES: number;
/** largest non-WebP image Baileys reads to convert into a sticker or the tray icon */
export declare const MAX_STICKER_PACK_SOURCE_BYTES: number;
/**
 * Builds a ZIP with every entry stored (not deflated): WebP and PNG files are already compressed.
 * Stays inside what WA Web's WAWebMediaBoundedUnzip accepts: no ZIP64, no data descriptors,
 * no encryption flag and unique entry names.
 */
export declare const buildStoredZip: (entries: {
    name: string;
    data: Buffer;
}[]) => Buffer<ArrayBuffer>;
/** Zips, encrypts and uploads a sticker pack, and returns the `stickerPackMessage` that points at it */
export declare const prepareStickerPackMessage: (pack: StickerPackOptions, options: MessageContentGenerationOptions) => Promise<proto.Message.IStickerPackMessage>;
