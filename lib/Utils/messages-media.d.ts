import { Boom } from '@hapi/boom';
import type { Agent } from 'https';
import { proto } from 'protococktail';
import { Readable, Transform } from 'stream';
import { URL } from 'url';
import { type MediaType } from '../Defaults/index.js';
import type { DownloadableMessage, MediaConnInfo, MediaDecryptionKeyInfo, SocketConfig, WAMediaUpload, WAMediaUploadFunction, WAMessageContent, WAMessageKey } from '../Types/index.js';
import { type BinaryNode } from '../WABinary/index.js';
import type { ILogger } from './logger.js';
export declare const hkdfInfoKey: (type: MediaType) => string;
export declare const getRawMediaUploadData: (media: WAMediaUpload, mediaType: MediaType, logger?: ILogger) => Promise<{
    filePath: string;
    fileSha256: NonSharedBuffer;
    fileLength: number;
}>;
/** generates all the keys required to encrypt/decrypt & sign a media message */
export declare function getMediaKeys(buffer: Uint8Array | string | null | undefined, mediaType: MediaType): Promise<MediaDecryptionKeyInfo>;
/**
 * Same check as WA Web's WAWebWebp.isAnimatedWebp: a RIFF/WEBP file whose first
 * chunk is VP8X, with the animation bit (0x02) set in the VP8X flags byte.
 */
export declare const isAnimatedWebp: (buffer: Buffer) => boolean;
/** Reads the WebP header of a file on disk and checks it with {@link isAnimatedWebp} */
export declare const isAnimatedWebpFile: (filePath: string) => Promise<boolean>;
export declare const extractImageThumb: (bufferOrFilePath: Readable | Buffer | string, width?: number) => Promise<{
    buffer: any;
    original: {
        width: any;
        height: any;
    };
}>;
export declare const encodeBase64EncodedStringForUpload: (b64: string) => string;
export declare const generateProfilePicture: (mediaUpload: WAMediaUpload, dimensions?: {
    width: number;
    height: number;
}) => Promise<{
    img: Buffer<ArrayBufferLike>;
}>;
/** gets the SHA256 of the given media message */
export declare const mediaMessageSHA256B64: (message: WAMessageContent) => string | null | undefined;
/** the mimetype of an audio file from its headers, or undefined if it isn't one WhatsApp takes as audio */
export declare const getAudioMimetype: (filePath: string) => Promise<string | undefined>;
/**
 * Reads the duration in seconds of an Ogg (Opus, Vorbis, FLAC, Speex), MP4/M4A, MP3, AAC (ADTS), WAV, AMR or FLAC file
 * from its headers, without decoding it. A file path is read in place, only the parts that are needed;
 * a stream is buffered, and if it runs past 64 MiB it is not read further and the result is undefined.
 * Returns undefined for other formats & files whose duration can't be read.
 */
export declare function getAudioDuration(buffer: Buffer | string | Readable): Promise<number | undefined>;
/**
  referenced from and modifying https://github.com/wppconnect-team/wa-js/blob/main/src/chat/functions/prepareAudioWaveform.ts
 */
export declare function getAudioWaveform(buffer: Buffer | string | Readable, logger?: ILogger): Promise<Uint8Array<ArrayBuffer> | undefined>;
export declare const toReadable: (buffer: Buffer) => Readable;
export declare const toBuffer: (stream: Readable) => Promise<Buffer<ArrayBuffer>>;
export declare const getStream: (item: WAMediaUpload, opts?: RequestInit & {
    maxContentLength?: number;
}) => Promise<{
    readonly stream: Readable;
    readonly type: "buffer";
} | {
    readonly stream: Readable;
    readonly type: "readable";
} | {
    readonly stream: Readable;
    readonly type: "remote";
} | {
    readonly stream: import("fs").ReadStream;
    readonly type: "file";
}>;
/** generates a thumbnail for a given media, if required */
export declare function generateThumbnail(file: string, mediaType: 'video' | 'image', options: {
    logger?: ILogger;
}): Promise<{
    thumbnail: string | undefined;
    originalImageDimensions: {
        width: number;
        height: number;
    } | undefined;
}>;
/**
 * Reads the duration & display size of an MP4/MOV video from its `moov` box,
 * without loading the file into memory or needing ffmpeg.
 * Returns undefined if the file is not an MP4/MOV or carries neither value.
 */
export declare function getVideoMetadata(filePath: string): Promise<{
    seconds?: number;
    width?: number;
    height?: number;
} | undefined>;
export declare const getHttpStream: (url: string | URL, options?: RequestInit & {
    isStream?: true;
    /** Node http/https Agent (e.g. SocksProxyAgent). Uses node:http(s) since native fetch only accepts undici dispatchers. */
    agent?: Agent;
    /** when set, redirects are followed only to URLs this accepts; others throw */
    isAllowedRedirect?: (url: URL) => boolean;
}) => Promise<Readable>;
type EncryptedStreamOptions = {
    saveOriginalFileIfRequired?: boolean;
    logger?: ILogger;
    opts?: RequestInit;
    /** encrypt with this key instead of a new random one, e.g. for a thumbnail that shares its message's key */
    mediaKey?: Buffer<ArrayBuffer>;
};
export declare const encryptedStream: (media: WAMediaUpload, mediaType: MediaType, { logger, saveOriginalFileIfRequired, opts, mediaKey: givenMediaKey }?: EncryptedStreamOptions) => Promise<{
    mediaKey: Buffer<ArrayBuffer>;
    originalFilePath: string | undefined;
    encFilePath: string;
    mac: Buffer<ArrayBuffer>;
    fileEncSha256: NonSharedBuffer;
    fileSha256: NonSharedBuffer;
    fileLength: number;
    streamingSidecar: Buffer<ArrayBuffer> | undefined;
}>;
export declare const DEF_MEDIA_HOST = "mmg.whatsapp.net";
export type MediaDownloadOptions = {
    startByte?: number;
    endByte?: number;
    options?: RequestInit;
    /** Optional Node http/https Agent (e.g. SocksProxyAgent) for downloading media. */
    agent?: Agent;
    /** Optional media host override; falls back to DEF_MEDIA_HOST when not provided. */
    host?: string;
};
export declare const getUrlFromDirectPath: (directPath: string, host?: string) => string;
/** Whether a host may serve WhatsApp media. Only WhatsApp's own domain is accepted. */
export declare const isWhatsAppMediaHost: (host: string) => boolean;
export declare const downloadContentFromMessage: ({ mediaKey, directPath, url }: DownloadableMessage, type: MediaType, opts?: MediaDownloadOptions) => Promise<Transform>;
/**
 * Decrypts and downloads an AES256-CBC encrypted file given the keys.
 * The file is the ciphertext followed by a 10 byte MAC.
 *
 * When the whole file is downloaded and `macKey` is given, the MAC is checked and the
 * stream errors if it does not match. Decrypted bytes are streamed as they arrive, so
 * a consumer reading the stream must treat its data as untrusted until the stream ends
 * without an error. Range downloads (`startByte`/`endByte`) cannot check the MAC.
 * */
export declare const downloadEncryptedContent: (downloadUrl: string, { cipherKey, iv, macKey }: MediaDecryptionKeyInfo, { startByte, endByte, options, agent }?: MediaDownloadOptions) => Promise<Transform>;
export declare function extensionForMediaMessage(message: WAMessageContent): string;
type MediaUploadResult = {
    url?: string;
    direct_path?: string;
    handle?: string;
    thumbnail_info?: {
        thumbnail_direct_path?: string;
        thumbnail_sha256?: string;
    };
    meta_hmac?: string;
    ts?: number;
    fbid?: number;
};
export type UploadParams = {
    url: string;
    filePath: string;
    headers: Record<string, string>;
    timeoutMs?: number;
    agent?: Agent;
};
export declare const uploadWithNodeHttp: ({ url, filePath, headers, timeoutMs, agent }: UploadParams, redirectCount?: number) => Promise<MediaUploadResult | undefined>;
export declare const getWAUploadToServer: ({ customUploadHosts, fetchAgent, logger, options }: SocketConfig, refreshMediaConn: (force: boolean) => Promise<MediaConnInfo>) => WAMediaUploadFunction;
/**
 * Generate a binary node that will request the phone to re-upload the media & return the newly uploaded URL
 */
export declare const encryptMediaRetryRequest: (key: WAMessageKey, mediaKey: Uint8Array | string, meId: string) => BinaryNode;
export declare const decodeMediaRetryNode: (node: BinaryNode) => {
    key: WAMessageKey;
    media?: {
        ciphertext: Uint8Array;
        iv: Uint8Array;
    };
    error?: Boom;
};
export declare const decryptMediaRetryData: ({ ciphertext, iv }: {
    ciphertext: Uint8Array;
    iv: Uint8Array;
}, mediaKey: Uint8Array | string, msgId: string) => proto.MediaRetryNotification;
export declare const getStatusCodeForMediaRetry: (code: number) => 200 | 412 | 404 | 418;
export {};
