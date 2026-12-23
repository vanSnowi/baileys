import { Boom } from '@hapi/boom';
import { randomBytes } from 'crypto';
import { promises as fs } from 'fs';
import { proto } from 'protococktail';
import {} from 'stream';
import { CALL_AUDIO_PREFIX, CALL_VIDEO_PREFIX, MEDIA_KEYS, URL_REGEX, WA_DEFAULT_EPHEMERAL } from '../Defaults/index.js';
import { WAMessageStatus, WAProto } from '../Types/index.js';
import { isJidGroup, isJidNewsletter, isJidStatusBroadcast, jidNormalizedUser } from '../WABinary/index.js';
import { sha256 } from './crypto.js';
import { generateMessageIDV2, getKeyAuthor, unixTimestampSeconds } from './generics.js';
import { hasGroupStatusWrapper, isGroupStatusAddon, wrapGroupStatusMessage } from './group-status.js';
import { httpFetch } from './http-request.js';
import { buildInteractiveContent, buildListMessage, buildNativeFlowResponse, buildTemplateMessage, replyButtonsToInteractive } from './interactive-messages.js';
import { downloadContentFromMessage, encryptedStream, generateThumbnail, getAudioDuration, getAudioMimetype, getAudioWaveform, getRawMediaUploadData, getVideoMetadata, isAnimatedWebp, isAnimatedWebpFile } from './messages-media.js';
import { registerNewsletterMediaHandle } from './newsletter-media.js';
import { shouldIncludeReportingToken } from './reporting-utils.js';
import { prepareStickerPackMessage } from './sticker-pack.js';
import { canCarryStickerSound, readStickerSound, wrapSoundSticker } from './sticker-sound.js';
const MIMETYPE_MAP = {
    image: 'image/jpeg',
    video: 'video/mp4',
    document: 'application/pdf',
    audio: 'audio/ogg; codecs=opus',
    sticker: 'image/webp',
    'product-catalog-image': 'image/jpeg'
};
const MessageTypeProto = {
    image: WAProto.Message.ImageMessage,
    video: WAProto.Message.VideoMessage,
    audio: WAProto.Message.AudioMessage,
    sticker: WAProto.Message.StickerMessage,
    document: WAProto.Message.DocumentMessage
};
/**
 * Uses a regex to test whether the string contains a URL, and returns the URL if it does.
 * @param text eg. hello https://google.com
 * @returns the URL, eg. https://google.com
 */
export const extractUrlFromText = (text) => text.match(URL_REGEX)?.[0];
export const generateLinkPreviewIfRequired = async (text, getUrlInfo, logger) => {
    const url = extractUrlFromText(text);
    if (!!getUrlInfo && url) {
        try {
            const urlInfo = await getUrlInfo(url);
            return urlInfo;
        }
        catch (error) {
            // ignore if fails
            logger?.warn({ trace: error.stack }, 'url generation failed');
        }
    }
};
/** ARGB value of a hex string (`#RRGGBB` or `#AARRGGBB`) or a number, as an unsigned 32 bit integer */
const assertColor = (color) => {
    if (typeof color === 'number') {
        return color >>> 0;
    }
    let hex = color.trim().replace('#', '');
    if (hex.length <= 6) {
        hex = 'FF' + hex.padStart(6, '0');
    }
    return parseInt(hex, 16);
};
const hasBackgroundColor = ({ backgroundColor }) => typeof backgroundColor === 'number' || !!backgroundColor;
export const prepareWAMessageMedia = async (message, options) => {
    const logger = options.logger;
    let mediaType;
    for (const key of MEDIA_KEYS) {
        if (key in message) {
            mediaType = key;
        }
    }
    if (!mediaType) {
        throw new Boom('Invalid media type', { statusCode: 400 });
    }
    const uploadData = {
        ...message,
        media: message[mediaType]
    };
    delete uploadData[mediaType];
    // a sidecar only matches the encryption it was computed from; a caller-supplied
    // one (e.g. copied off a received message) would break partial playback
    delete uploadData.streamingSidecar;
    const isNewsletter = !!options.jid && isJidNewsletter(options.jid);
    // a voice note always goes out as Ogg Opus; other audio gets the type of the file
    const requiresAudioMimetype = mediaType === 'audio' && !uploadData.mimetype && !uploadData.ptt;
    // The protobuf cache holds encrypted chat media and cannot carry a newsletter upload handle.
    const cacheableKey = !isNewsletter &&
        typeof uploadData.media === 'object' &&
        'url' in uploadData.media &&
        !!uploadData.media.url &&
        !!options.mediaCache &&
        // kept apart, as an entry of the other kind can hold a mimetype set by the caller
        (requiresAudioMimetype ? 'audio-detected' : mediaType) + ':' + uploadData.media.url.toString();
    if (mediaType === 'document' && !uploadData.fileName) {
        uploadData.fileName = 'file';
    }
    if (!uploadData.mimetype) {
        uploadData.mimetype = MIMETYPE_MAP[mediaType];
    }
    // set before the cache is read: the color belongs to this message, not to the uploaded file
    if (mediaType === 'audio' && uploadData.ptt === true && hasBackgroundColor(options)) {
        uploadData.backgroundArgb = assertColor(options.backgroundColor);
    }
    if (cacheableKey) {
        const mediaBuff = await options.mediaCache.get(cacheableKey);
        if (mediaBuff) {
            logger?.debug({ cacheableKey }, 'got media cache hit');
            const obj = proto.Message.decode(mediaBuff);
            const key = `${mediaType}Message`;
            if (requiresAudioMimetype) {
                // the cached message has the type read from the file
                delete uploadData.mimetype;
            }
            // the cached copy may carry the color of the message that uploaded it
            delete obj.audioMessage?.backgroundArgb;
            Object.assign(obj[key], { ...uploadData, media: undefined });
            return obj;
        }
    }
    const requiresDurationComputation = mediaType === 'audio' && typeof uploadData.seconds === 'undefined';
    const requiresThumbnailComputation = (mediaType === 'image' || mediaType === 'video') && typeof uploadData['jpegThumbnail'] === 'undefined';
    const requiresWaveformProcessing = mediaType === 'audio' && uploadData.ptt === true && typeof uploadData.waveform === 'undefined';
    // without these the recipient sees no duration & a guessed bubble shape until the video downloads
    const requiresVideoMetadata = mediaType === 'video' &&
        (typeof uploadData.seconds === 'undefined' ||
            typeof uploadData.width === 'undefined' ||
            typeof uploadData.height === 'undefined');
    // WA Web sets isAnimated from the file (WAWebStickerUtils); callers rarely know to pass it
    let requiresAnimationDetection = mediaType === 'sticker' && typeof uploadData.isAnimated === 'undefined';
    if (requiresAnimationDetection && Buffer.isBuffer(uploadData.media)) {
        uploadData.isAnimated = isAnimatedWebp(uploadData.media);
        requiresAnimationDetection = false;
    }
    /** Fills in what the receiving client needs to render the media and the caller left out */
    const addMediaMetadata = async (filePath) => {
        try {
            if (requiresAudioMimetype) {
                // on its own, so a failure doesn't cost the duration as well
                const detected = await getAudioMimetype(filePath).catch(err => {
                    logger?.warn({ err }, 'failed to read audio mimetype');
                    return undefined;
                });
                uploadData.mimetype = detected ?? uploadData.mimetype;
                logger?.debug({ mimetype: uploadData.mimetype }, 'read audio mimetype');
            }
            if (requiresThumbnailComputation) {
                const { thumbnail, originalImageDimensions } = await generateThumbnail(filePath, mediaType, options);
                uploadData.jpegThumbnail = thumbnail;
                if (originalImageDimensions) {
                    uploadData.width ?? (uploadData.width = originalImageDimensions.width);
                    uploadData.height ?? (uploadData.height = originalImageDimensions.height);
                    logger?.debug('set dimensions');
                }
                logger?.debug('generated thumbnail');
            }
            if (requiresDurationComputation) {
                uploadData.seconds = await getAudioDuration(filePath);
                logger?.debug('computed audio duration');
            }
            if (requiresVideoMetadata) {
                const metadata = await getVideoMetadata(filePath);
                if (metadata) {
                    uploadData.seconds ?? (uploadData.seconds = metadata.seconds);
                    // keep caller-provided dimensions together rather than mixing them with the file's
                    if (typeof uploadData.width === 'undefined' && typeof uploadData.height === 'undefined') {
                        uploadData.width = metadata.width;
                        uploadData.height = metadata.height;
                    }
                    logger?.debug({ metadata }, 'read video metadata');
                }
            }
            if (requiresWaveformProcessing) {
                uploadData.waveform = await getAudioWaveform(filePath, logger);
                logger?.debug('processed waveform');
            }
            if (requiresAnimationDetection) {
                uploadData.isAnimated = await isAnimatedWebpFile(filePath);
                logger?.debug({ isAnimated: uploadData.isAnimated }, 'detected sticker animation');
            }
        }
        catch (error) {
            logger?.warn({ trace: error.stack }, 'failed to obtain extra info');
        }
    };
    if (isNewsletter) {
        logger?.info('Preparing raw media for newsletter');
        const { filePath, fileSha256, fileLength } = await getRawMediaUploadData(uploadData.media, options.mediaTypeOverride || mediaType, logger);
        let uploadType = mediaType;
        if (mediaType === 'video') {
            uploadType = uploadData.ptv ? 'ptv' : uploadData.gifPlayback ? 'gif' : 'video';
        }
        else if (mediaType === 'audio' && uploadData.ptt) {
            uploadType = 'ptt';
        }
        // channel media is sent unencrypted, so the uploaded file is the original
        const metadata = addMediaMetadata(filePath);
        let upload;
        try {
            upload = await options.upload(filePath, {
                fileEncSha256B64: fileSha256.toString('base64'),
                mediaType: uploadType,
                timeoutMs: options.mediaUploadTimeoutMs,
                newsletter: true
            });
        }
        finally {
            // addMediaMetadata never rejects; let it finish reading the file before it is removed
            await metadata;
            await fs.unlink(filePath).catch(err => logger?.warn({ err }, 'failed to remove temporary newsletter media'));
        }
        const { mediaUrl, directPath, handle, thumbnailDirectPath, thumbnailSha256 } = upload;
        const obj = WAProto.Message.fromObject({
            // todo: add more support here
            [`${mediaType}Message`]: MessageTypeProto[mediaType].fromObject({
                url: mediaUrl,
                directPath,
                fileSha256,
                fileLength,
                // channel previews load this server-generated thumbnail (WAWebGenerateImageMessageProto)
                ...(thumbnailDirectPath && thumbnailSha256
                    ? { thumbnailDirectPath, thumbnailSha256: Buffer.from(thumbnailSha256, 'base64') }
                    : {}),
                ...uploadData,
                media: undefined
            })
        });
        if (uploadData.ptv) {
            obj.ptvMessage = obj.videoMessage;
            delete obj.videoMessage;
        }
        if (obj.stickerMessage) {
            obj.stickerMessage.stickerSentTs = Date.now();
        }
        if (handle) {
            const key = getContentType(obj);
            const payload = key && obj[key];
            if (payload && typeof payload === 'object') {
                registerNewsletterMediaHandle(payload, handle);
            }
        }
        return obj;
    }
    const requiresOriginalForSomeProcessing = requiresAudioMimetype ||
        requiresDurationComputation ||
        requiresThumbnailComputation ||
        requiresWaveformProcessing ||
        requiresVideoMetadata ||
        requiresAnimationDetection;
    const { mediaKey, encFilePath, originalFilePath, fileEncSha256, fileSha256, fileLength, streamingSidecar } = await encryptedStream(uploadData.media, options.mediaTypeOverride || mediaType, {
        logger,
        saveOriginalFileIfRequired: requiresOriginalForSomeProcessing,
        opts: options.options
    });
    const fileEncSha256B64 = fileEncSha256.toString('base64');
    const metadata = addMediaMetadata(originalFilePath);
    const { mediaUrl, directPath } = await (async () => {
        const result = await options.upload(encFilePath, {
            fileEncSha256B64,
            mediaType,
            timeoutMs: options.mediaUploadTimeoutMs
        });
        logger?.debug({ mediaType, cacheableKey }, 'uploaded media');
        return result;
    })().finally(async () => {
        // addMediaMetadata never rejects; let it finish reading the original before it is removed
        await metadata;
        // each on its own, so a failure doesn't leave the other file behind
        await Promise.all([encFilePath, originalFilePath].map(path => path && fs.unlink(path).catch(err => logger?.warn({ err }, 'failed to remove tmp file'))));
        logger?.debug('removed tmp files');
    });
    const obj = WAProto.Message.fromObject({
        [`${mediaType}Message`]: MessageTypeProto[mediaType].fromObject({
            url: mediaUrl,
            directPath,
            mediaKey,
            fileEncSha256,
            fileSha256,
            fileLength,
            ...(streamingSidecar ? { streamingSidecar } : {}),
            mediaKeyTimestamp: unixTimestampSeconds(),
            ...uploadData,
            media: undefined
        })
    });
    if (uploadData.ptv) {
        obj.ptvMessage = obj.videoMessage;
        delete obj.videoMessage;
    }
    if (cacheableKey) {
        logger?.debug({ cacheableKey }, 'set cache');
        await options.mediaCache.set(cacheableKey, WAProto.Message.encode(obj).finish());
    }
    return obj;
};
export const prepareDisappearingMessageSettingContent = (ephemeralExpiration) => {
    ephemeralExpiration = ephemeralExpiration || 0;
    const content = {
        ephemeralMessage: {
            message: {
                protocolMessage: {
                    type: WAProto.Message.ProtocolMessage.Type.EPHEMERAL_SETTING,
                    ephemeralExpiration
                }
            }
        }
    };
    return WAProto.Message.fromObject(content);
};
/**
 * Generate forwarded message content like WA does
 * @param message the message to forward
 * @param options.forceForward will show the message as forwarded even if it is from you
 */
export const generateForwardMessageContent = (message, forceForward) => {
    let content = message.message;
    if (!content) {
        throw new Boom('no content in message', { statusCode: 400 });
    }
    // hacky copy
    content = normalizeMessageContent(content);
    content = proto.Message.decode(proto.Message.encode(content).finish());
    let key = Object.keys(content)[0];
    let score = content?.[key]?.contextInfo?.forwardingScore || 0;
    score += message.key.fromMe && !forceForward ? 0 : 1;
    if (key === 'conversation') {
        content.extendedTextMessage = { text: content[key] };
        delete content.conversation;
        key = 'extendedTextMessage';
    }
    const key_ = content?.[key];
    if (score > 0) {
        key_.contextInfo = { forwardingScore: score, isForwarded: true };
    }
    else {
        key_.contextInfo = {};
    }
    return content;
};
export const hasNonNullishProperty = (message, key) => {
    return (typeof message === 'object' &&
        message !== null &&
        key in message &&
        message[key] !== null &&
        message[key] !== undefined);
};
function hasOptionalProperty(obj, key) {
    return typeof obj === 'object' && obj !== null && key in obj && obj[key] !== null;
}
export const generateWAMessageContent = async (message, options) => {
    var _a, _b;
    let m = {};
    const prepareInteractiveMedia = media => prepareWAMessageMedia(media, options);
    // a raw buttonsMessage is dropped by WA Web and not rendered by the phone apps, only its copy button form is
    if (message.buttonsMessage) {
        throw new Boom('buttonsMessage is no longer sent; use replyButtons or interactive (native flow) instead', {
            statusCode: 400
        });
    }
    else if (hasNonNullishProperty(message, 'interactive')) {
        m = await buildInteractiveContent(message.interactive, prepareInteractiveMedia, options.logger);
    }
    else if (hasNonNullishProperty(message, 'replyButtons')) {
        m = await buildInteractiveContent(replyButtonsToInteractive(message.replyButtons), prepareInteractiveMedia, options.logger);
    }
    else if (hasNonNullishProperty(message, 'template')) {
        m.templateMessage = await buildTemplateMessage(message.template, prepareInteractiveMedia);
    }
    else if (hasNonNullishProperty(message, 'list')) {
        m.listMessage = buildListMessage(message.list);
    }
    else if (hasNonNullishProperty(message, 'nativeFlowResponse')) {
        m.interactiveResponseMessage = buildNativeFlowResponse(message.nativeFlowResponse);
    }
    else if (hasNonNullishProperty(message, 'text')) {
        const extContent = { text: message.text };
        let urlInfo = message.linkPreview;
        if (typeof urlInfo === 'undefined') {
            urlInfo = await generateLinkPreviewIfRequired(message.text, options.getUrlInfo, options.logger);
        }
        if (urlInfo) {
            extContent.matchedText = urlInfo['matched-text'];
            extContent.jpegThumbnail = urlInfo.jpegThumbnail;
            extContent.description = urlInfo.description;
            extContent.title = urlInfo.title;
            extContent.previewType = 0;
            const img = urlInfo.highQualityThumbnail;
            if (img) {
                extContent.thumbnailDirectPath = img.directPath;
                extContent.mediaKey = img.mediaKey;
                extContent.mediaKeyTimestamp = img.mediaKeyTimestamp;
                extContent.thumbnailWidth = img.width;
                extContent.thumbnailHeight = img.height;
                extContent.thumbnailSha256 = img.fileSha256;
                extContent.thumbnailEncSha256 = img.fileEncSha256;
            }
        }
        if (hasBackgroundColor(options)) {
            extContent.backgroundArgb = assertColor(options.backgroundColor);
        }
        if (options.font) {
            extContent.font = options.font;
        }
        m.extendedTextMessage = extContent;
    }
    else if (hasNonNullishProperty(message, 'contacts')) {
        const contactLen = message.contacts.contacts.length;
        if (!contactLen) {
            throw new Boom('require atleast 1 contact', { statusCode: 400 });
        }
        if (contactLen === 1) {
            m.contactMessage = WAProto.Message.ContactMessage.create(message.contacts.contacts[0]);
        }
        else {
            m.contactsArrayMessage = WAProto.Message.ContactsArrayMessage.create(message.contacts);
        }
    }
    else if (hasNonNullishProperty(message, 'location')) {
        m.locationMessage = WAProto.Message.LocationMessage.create(message.location);
    }
    else if (hasNonNullishProperty(message, 'react')) {
        if (!message.react.senderTimestampMs) {
            message.react.senderTimestampMs = Date.now();
        }
        const react = options.jid && isJidStatusBroadcast(options.jid) && message.react.key
            ? {
                ...message.react,
                key: {
                    ...message.react.key,
                    remoteJid: message.react.key.remoteJid || options.jid,
                    ...(message.react.key.participant
                        ? { participant: jidNormalizedUser(message.react.key.participant) }
                        : {})
                }
            }
            : message.react;
        m.reactionMessage = WAProto.Message.ReactionMessage.create(react);
    }
    else if (hasNonNullishProperty(message, 'delete')) {
        m.protocolMessage = {
            key: message.delete,
            type: WAProto.Message.ProtocolMessage.Type.REVOKE
        };
    }
    else if (hasNonNullishProperty(message, 'forward')) {
        m = generateForwardMessageContent(message.forward, message.force);
    }
    else if (hasNonNullishProperty(message, 'disappearingMessagesInChat')) {
        const exp = typeof message.disappearingMessagesInChat === 'boolean'
            ? message.disappearingMessagesInChat
                ? WA_DEFAULT_EPHEMERAL
                : 0
            : message.disappearingMessagesInChat;
        m = prepareDisappearingMessageSettingContent(exp);
    }
    else if (hasNonNullishProperty(message, 'botInvoke')) {
        m.botInvokeMessage = {
            message: message.botInvoke
        };
    }
    else if (hasNonNullishProperty(message, 'groupInvite')) {
        m.groupInviteMessage = {};
        m.groupInviteMessage.inviteCode = message.groupInvite.inviteCode;
        m.groupInviteMessage.inviteExpiration = message.groupInvite.inviteExpiration;
        m.groupInviteMessage.caption = message.groupInvite.text;
        m.groupInviteMessage.groupJid = message.groupInvite.jid;
        m.groupInviteMessage.groupName = message.groupInvite.subject;
        //TODO: use built-in interface and get disappearing mode info etc.
        //TODO: cache / use store!?
        if (options.getProfilePicUrl) {
            const pfpUrl = await options.getProfilePicUrl(message.groupInvite.jid, 'preview');
            if (pfpUrl) {
                const resp = await httpFetch(pfpUrl, {
                    method: 'GET',
                    dispatcher: options.options?.dispatcher,
                    agent: options.options?.agent
                });
                if (resp.ok) {
                    const buf = Buffer.from(await resp.arrayBuffer());
                    m.groupInviteMessage.jpegThumbnail = buf;
                }
            }
        }
    }
    else if (hasNonNullishProperty(message, 'pin')) {
        m.pinInChatMessage = {};
        m.messageContextInfo = {};
        m.pinInChatMessage.key = message.pin;
        m.pinInChatMessage.type = message.type;
        m.pinInChatMessage.senderTimestampMs = Date.now();
        m.messageContextInfo.messageAddOnDurationInSecs = message.type === 1 ? message.time || 86400 : 0;
    }
    else if (hasNonNullishProperty(message, 'keep') || hasNonNullishProperty(message, 'unkeep')) {
        const undo = !hasNonNullishProperty(message, 'keep');
        const key = undo ? message.unkeep : message.keep;
        if (!key.id || !key.remoteJid) {
            throw new Boom('keep and unkeep require the key of the message', { statusCode: 400 });
        }
        const { remoteJid, fromMe, id, participant } = key;
        m.keepInChatMessage = {
            key: { remoteJid, fromMe: !!fromMe, id, ...(participant ? { participant } : {}) },
            keepType: undo ? proto.KeepType.UNDO_KEEP_FOR_ALL : proto.KeepType.KEEP_FOR_ALL,
            timestampMs: Date.now()
        };
    }
    else if (hasNonNullishProperty(message, 'buttonReply')) {
        switch (message.type) {
            case 'template':
                m.templateButtonReplyMessage = {
                    selectedDisplayText: message.buttonReply.displayText,
                    selectedId: message.buttonReply.id,
                    selectedIndex: message.buttonReply.index,
                    selectedCarouselCardIndex: message.buttonReply.carouselCardIndex
                };
                break;
            case 'plain':
                m.buttonsResponseMessage = {
                    selectedButtonId: message.buttonReply.id,
                    selectedDisplayText: message.buttonReply.displayText,
                    type: proto.Message.ButtonsResponseMessage.Type.DISPLAY_TEXT
                };
                break;
        }
    }
    else if (hasOptionalProperty(message, 'ptv') && message.ptv && !(options.jid && isJidNewsletter(options.jid))) {
        const { videoMessage } = await prepareWAMessageMedia({ video: message.video }, options);
        m.ptvMessage = videoMessage;
    }
    else if (hasNonNullishProperty(message, 'product')) {
        const { imageMessage } = await prepareWAMessageMedia({ image: message.product.productImage }, options);
        m.productMessage = WAProto.Message.ProductMessage.create({
            ...message,
            product: {
                ...message.product,
                productImage: imageMessage
            }
        });
    }
    else if (hasNonNullishProperty(message, 'listReply')) {
        m.listResponseMessage = { ...message.listReply };
    }
    else if (hasNonNullishProperty(message, 'event')) {
        m.eventMessage = {};
        const startTime = Math.floor(message.event.startDate.getTime() / 1000);
        if (message.event.call && options.getCallLink) {
            const token = await options.getCallLink(message.event.call, { startTime });
            m.eventMessage.joinLink = (message.event.call === 'audio' ? CALL_AUDIO_PREFIX : CALL_VIDEO_PREFIX) + token;
        }
        m.messageContextInfo = {
            // encKey
            messageSecret: message.event.messageSecret || randomBytes(32)
        };
        m.eventMessage.name = message.event.name;
        m.eventMessage.description = message.event.description;
        m.eventMessage.startTime = startTime;
        m.eventMessage.endTime = message.event.endDate ? message.event.endDate.getTime() / 1000 : undefined;
        m.eventMessage.isCanceled = message.event.isCancelled ?? false;
        m.eventMessage.extraGuestsAllowed = message.event.extraGuestsAllowed;
        m.eventMessage.isScheduleCall = message.event.isScheduleCall ?? false;
        m.eventMessage.location = message.event.location;
        if (message.event.reminderOffsetSec !== undefined) {
            if (!Number.isInteger(message.event.reminderOffsetSec) || message.event.reminderOffsetSec < 0) {
                throw new Boom('event.reminderOffsetSec must be a whole number of seconds, 0 or more', { statusCode: 400 });
            }
            m.eventMessage.hasReminder = true;
            m.eventMessage.reminderOffsetSec = message.event.reminderOffsetSec;
        }
    }
    else if (hasNonNullishProperty(message, 'poll')) {
        (_a = message.poll).selectableCount || (_a.selectableCount = 0);
        (_b = message.poll).toAnnouncementGroup || (_b.toAnnouncementGroup = false);
        if (!Array.isArray(message.poll.values)) {
            throw new Boom('Invalid poll values', { statusCode: 400 });
        }
        if (message.poll.selectableCount < 0 || message.poll.selectableCount > message.poll.values.length) {
            throw new Boom(`poll.selectableCount in poll should be >= 0 and <= ${message.poll.values.length}`, {
                statusCode: 400
            });
        }
        m.messageContextInfo = {
            // encKey
            messageSecret: message.poll.messageSecret || randomBytes(32)
        };
        const { contentType, optionImageHashes } = message.poll;
        if ((contentType === 'IMAGE' || optionImageHashes) &&
            (contentType !== 'IMAGE' ||
                optionImageHashes?.length !== message.poll.values.length ||
                message.poll.values.some((_, index) => optionImageHashes[index]?.length !== 32))) {
            throw new Boom('Provide one SHA-256 image digest per image poll option', { statusCode: 400 });
        }
        const pollCreationMessage = {
            name: message.poll.name,
            selectableOptionsCount: message.poll.selectableCount,
            pollContentType: contentType && proto.Message.PollContentType[contentType],
            options: message.poll.values.map((optionName, index) => {
                const imageHash = optionImageHashes?.[index];
                if (!imageHash)
                    return { optionName };
                // WhatsApp matches the option against the child's fileSha256 using this hash.
                const nameHash = sha256(Buffer.from(optionName)).toString('hex');
                const optionHash = sha256(Buffer.from(nameHash + Buffer.from(imageHash).toString('base64'))).toString('hex');
                return { optionName, optionHash };
            })
        };
        if (message.poll.toAnnouncementGroup) {
            // poll v2 is for community announcement groups (single select and multiple)
            m.pollCreationMessageV2 = pollCreationMessage;
        }
        else {
            if (message.poll.selectableCount === 1 || contentType === 'IMAGE') {
                // WA Web uses v3 for single-select and image polls.
                m.pollCreationMessageV3 = pollCreationMessage;
            }
            else {
                // poll for multiple choice polls
                m.pollCreationMessage = pollCreationMessage;
            }
        }
    }
    else if (hasNonNullishProperty(message, 'album')) {
        m.albumMessage = {
            expectedImageCount: message.album.expectedImageCount,
            expectedVideoCount: message.album.expectedVideoCount
        };
    }
    else if (hasNonNullishProperty(message, 'sharePhoneNumber')) {
        m.protocolMessage = {
            type: proto.Message.ProtocolMessage.Type.SHARE_PHONE_NUMBER
        };
    }
    else if (hasNonNullishProperty(message, 'requestPhoneNumber')) {
        m.requestPhoneNumberMessage = {};
    }
    else if (hasNonNullishProperty(message, 'requestLocation')) {
        m.requestLocationMessage = {};
    }
    else if (hasNonNullishProperty(message, 'limitSharing')) {
        m.protocolMessage = {
            type: proto.Message.ProtocolMessage.Type.LIMIT_SHARING,
            limitSharing: {
                sharingLimited: message.limitSharing === true,
                trigger: 1,
                limitSharingSettingTimestamp: Date.now(),
                initiatedByMe: true
            }
        };
    }
    else if (hasNonNullishProperty(message, 'stickerPack')) {
        m.stickerPackMessage = await prepareStickerPackMessage(message.stickerPack, options);
    }
    else if (hasNonNullishProperty(message, 'sticker') && message.sound) {
        const { sound, ...sticker } = message;
        if (!canCarryStickerSound(options.jid)) {
            throw new Boom('Stickers with sound cannot be sent to channels, statuses or bots', { statusCode: 400 });
        }
        const { audio, ...soundInfo } = await readStickerSound(sound, options.options);
        const [prepared, { audioMessage }] = await Promise.all([
            prepareWAMessageMedia(sticker, options),
            prepareWAMessageMedia({ audio, ...soundInfo }, options)
        ]);
        prepared.stickerMessage.audioMessage = audioMessage;
        m = prepared;
    }
    else if (hasNonNullishProperty(message, 'addPollOption')) {
        // needs the poll secret and sender JIDs, which only the socket resolves
        throw new Boom('addPollOption can only be sent through sendMessage', { statusCode: 400 });
    }
    else if (hasNonNullishProperty(message, 'pollVote') || hasNonNullishProperty(message, 'eventResponse')) {
        throw new Boom('pollVote and eventResponse can only be sent through sendMessage', { statusCode: 400 });
    }
    else {
        m = await prepareWAMessageMedia(message, options);
    }
    if (hasOptionalProperty(message, 'viewOnce') && !!message.viewOnce) {
        m = { viewOnceMessage: { message: m } };
    }
    if ((hasOptionalProperty(message, 'mentions') && message.mentions?.length) ||
        (hasOptionalProperty(message, 'mentionAll') && message.mentionAll)) {
        const target = m.documentWithCaptionMessage?.message ?? m;
        const messageType = Object.keys(target)[0];
        const key = target[messageType];
        if (key && 'contextInfo' in key) {
            key.contextInfo = key.contextInfo || {};
            if (message.mentions?.length) {
                key.contextInfo.mentionedJid = message.mentions;
            }
            if (message.mentionAll) {
                key.contextInfo.nonJidMentions = 1;
            }
        }
        else if (key) {
            key.contextInfo = {
                mentionedJid: message.mentions,
                nonJidMentions: message.mentionAll ? 1 : 0
            };
        }
    }
    if (hasOptionalProperty(message, 'edit')) {
        m = {
            protocolMessage: {
                key: message.edit,
                editedMessage: m,
                timestampMs: Date.now(),
                type: WAProto.Message.ProtocolMessage.Type.MESSAGE_EDIT
            }
        };
    }
    if (hasOptionalProperty(message, 'contextInfo') && !!message.contextInfo) {
        const target = m.documentWithCaptionMessage?.message ?? m;
        const messageType = Object.keys(target)[0];
        const key = target[messageType];
        if ('contextInfo' in key && !!key.contextInfo) {
            key.contextInfo = { ...key.contextInfo, ...message.contextInfo };
        }
        else if (key) {
            key.contextInfo = message.contextInfo;
        }
    }
    if (m.stickerMessage?.audioMessage && !canCarryStickerSound(options.jid)) {
        // only a forward gets here; WA Web forwards the sticker without its sound
        delete m.stickerMessage.audioMessage;
    }
    m = wrapSoundSticker(m);
    if (hasOptionalProperty(message, 'albumParentKey') && !!message.albumParentKey) {
        m.messageContextInfo = {
            ...m.messageContextInfo,
            messageAssociation: {
                associationType: WAProto.MessageAssociation.AssociationType.MEDIA_ALBUM,
                parentMessageKey: message.albumParentKey
            }
        };
    }
    if (shouldIncludeReportingToken(m)) {
        m.messageContextInfo = m.messageContextInfo || {};
        if (!m.messageContextInfo.messageSecret) {
            m.messageContextInfo.messageSecret = randomBytes(32);
        }
    }
    return WAProto.Message.create(m);
};
export const generateWAMessageFromContent = (jid, message, options) => {
    // set timestamp to now
    // if not specified
    if (!options.timestamp) {
        options.timestamp = new Date();
    }
    const innerMessage = normalizeMessageContent(message);
    const timestamp = unixTimestampSeconds(options.timestamp);
    const { quoted, userJid } = options;
    const isNewsletter = isJidNewsletter(jid);
    const quotedChat = quoted?.key.remoteJid;
    // WA Web only lets a channel post quote the same channel, so a quote from another chat is left out
    const canQuote = !isNewsletter || !quotedChat || jidNormalizedUser(quotedChat) === jidNormalizedUser(jid);
    // plain text has nowhere to carry the quote, so send it as extended text like sendMessage does
    if (quoted && canQuote && typeof innerMessage.conversation === 'string') {
        innerMessage.extendedTextMessage = { text: innerMessage.conversation };
        delete innerMessage.conversation;
    }
    const key = getContentType(innerMessage);
    if (quoted && canQuote) {
        // WAWebMsgModelUtils.getQuotedParticipantForContextInfo sets participant to the channel JID for channel posts,
        // and WAWebNewsletterSendMsgActionUtils.validateMsgDataForMsgSend rejects any other participant.
        const participant = isNewsletter
            ? jid
            : isJidNewsletter(quotedChat ?? undefined)
                ? quotedChat
                : quoted.key.fromMe
                    ? userJid // TODO: Add support for LIDs
                    : quoted.participant || quoted.key.participant || quoted.key.remoteJid;
        let quotedMsg = normalizeMessageContent(quoted.message);
        const msgType = getContentType(quotedMsg);
        // strip any redundant properties
        quotedMsg = proto.Message.create({ [msgType]: quotedMsg[msgType] });
        // copy the quoted payload so stripping its context leaves the caller's message as it was
        const quotedContent = quotedMsg[msgType];
        if (typeof quotedContent === 'object' && quotedContent && 'contextInfo' in quotedContent) {
            const copy = { ...quotedContent };
            delete copy.contextInfo;
            quotedMsg = proto.Message.create({ [msgType]: copy });
        }
        // WA Web quotes a sound sticker without its sound (WAWebStickersGenerateStickerMessageProto)
        if (quotedMsg.stickerMessage?.audioMessage) {
            quotedMsg.stickerMessage = { ...quotedMsg.stickerMessage, audioMessage: undefined };
        }
        const contextInfo = ('contextInfo' in innerMessage[key] && innerMessage[key]?.contextInfo) || {};
        contextInfo.participant = jidNormalizedUser(participant);
        contextInfo.stanzaId = quoted.key.id;
        contextInfo.quotedMessage = quotedMsg;
        // WAWebMsgModel.msgContextInfo only sets remoteJid when the quote comes from another chat
        // (a group or status quoted in a private reply). A device suffix or the LID/PN alias of
        // the same 1:1 chat is not another chat, and mobile clients drop the quote when it is set.
        const isSameChat = [quotedChat, quoted.key.remoteJidAlt].some(chat => !!chat && jidNormalizedUser(chat) === jidNormalizedUser(jid));
        if (quotedChat && !isSameChat) {
            contextInfo.remoteJid = quotedChat;
        }
        if (contextInfo && innerMessage[key]) {
            /* @ts-ignore */
            innerMessage[key].contextInfo = contextInfo;
        }
    }
    if (
    // if we want to send a disappearing message
    !!options?.ephemeralExpiration &&
        // and it's not a protocol message -- delete, toggle disappear message
        key !== 'protocolMessage' &&
        // already not converted to disappearing message
        key !== 'ephemeralMessage' &&
        // newsletters don't support ephemeral messages
        !isJidNewsletter(jid)) {
        /* @ts-ignore */
        innerMessage[key].contextInfo = {
            ...(innerMessage[key].contextInfo || {}),
            expiration: options.ephemeralExpiration || WA_DEFAULT_EPHEMERAL
            //ephemeralSettingTimestamp: options.ephemeralOptions.eph_setting_ts?.toString()
        };
    }
    // an already wrapped post (e.g. a stored one being regenerated) is still a post, not an addon
    const isGroupStatusPost = !!options.groupStatus && (hasGroupStatusWrapper(message) || !isGroupStatusAddon(message));
    if (options.groupStatus) {
        if (!isJidGroup(jid)) {
            throw new Boom('Group statuses can only be sent to a group', { statusCode: 400 });
        }
        message = wrapGroupStatusMessage(message);
    }
    message = WAProto.Message.create(message);
    const messageJSON = {
        key: {
            remoteJid: jid,
            fromMe: true,
            id: options?.messageId || generateMessageIDV2()
        },
        message: message,
        messageTimestamp: timestamp,
        messageStubParameters: [],
        participant: isJidGroup(jid) || isJidStatusBroadcast(jid) ? userJid : undefined, // TODO: Add support for LIDs
        status: WAMessageStatus.PENDING
    };
    const fullMessage = WAProto.WebMessageInfo.fromObject(messageJSON);
    if (isGroupStatusPost) {
        fullMessage.isGroupStatus = true;
    }
    return fullMessage;
};
export const generateWAMessage = async (jid, content, options) => {
    // ensure msg ID is with every log
    options.logger = options?.logger?.child({ msgId: options.messageId });
    // Pass jid in the options to generateWAMessageContent
    return generateWAMessageFromContent(jid, await generateWAMessageContent(content, { ...options, jid }), options);
};
/** Get the key to access the true type of content */
export const getContentType = (content) => {
    if (content) {
        const keys = Object.keys(content);
        const key = keys.find(k => (k === 'conversation' || k.includes('Message')) && k !== 'senderKeyDistributionMessage');
        return key;
    }
};
/**
 * Normalizes ephemeral, view once messages to regular message content
 * Eg. image messages in ephemeral messages, in view once messages etc.
 * @param content
 * @returns
 */
export const normalizeMessageContent = (content) => {
    if (!content) {
        return undefined;
    }
    // set max iterations to prevent an infinite loop
    for (let i = 0; i < 5; i++) {
        const inner = getFutureProofMessage(content);
        if (!inner) {
            break;
        }
        content = inner.message;
    }
    return content;
    function getFutureProofMessage(message) {
        return (message?.ephemeralMessage ||
            message?.viewOnceMessage ||
            message?.documentWithCaptionMessage ||
            message?.viewOnceMessageV2 ||
            message?.viewOnceMessageV2Extension ||
            message?.editedMessage ||
            message?.associatedChildMessage ||
            message?.pollCreationOptionImageMessage ||
            message?.groupStatusMessage ||
            message?.groupStatusMessageV2 ||
            // sound stickers: a stickerMessage carrying an audioMessage, wrapped so older clients skip it
            message?.audioStickerMessage);
    }
};
/**
 * Extract the true message content from a message
 * Eg. extracts the inner message from a disappearing message/view once message
 */
export const extractMessageContent = (content) => {
    const extractFromTemplateMessage = (msg) => {
        if (msg.imageMessage) {
            return { imageMessage: msg.imageMessage };
        }
        else if (msg.documentMessage) {
            return { documentMessage: msg.documentMessage };
        }
        else if (msg.videoMessage) {
            return { videoMessage: msg.videoMessage };
        }
        else if (msg.locationMessage) {
            return { locationMessage: msg.locationMessage };
        }
        else {
            return {
                conversation: 'contentText' in msg ? msg.contentText : 'hydratedContentText' in msg ? msg.hydratedContentText : ''
            };
        }
    };
    content = normalizeMessageContent(content);
    if (content?.buttonsMessage) {
        return extractFromTemplateMessage(content.buttonsMessage);
    }
    if (content?.templateMessage?.hydratedFourRowTemplate) {
        return extractFromTemplateMessage(content?.templateMessage?.hydratedFourRowTemplate);
    }
    if (content?.templateMessage?.hydratedTemplate) {
        return extractFromTemplateMessage(content?.templateMessage?.hydratedTemplate);
    }
    if (content?.templateMessage?.fourRowTemplate) {
        return extractFromTemplateMessage(content?.templateMessage?.fourRowTemplate);
    }
    // reply buttons and native flow carry their media in the interactive header
    const header = content?.interactiveMessage?.header;
    if (header?.imageMessage) {
        return { imageMessage: header.imageMessage };
    }
    else if (header?.videoMessage) {
        return { videoMessage: header.videoMessage };
    }
    else if (header?.documentMessage) {
        return { documentMessage: header.documentMessage };
    }
    return content;
};
/**
 * Returns the device predicted by message ID
 */
export const getDevice = (id) => /^3A.{18}$/.test(id)
    ? 'ios'
    : /^3E.{20}$/.test(id)
        ? 'web'
        : /^(.{21}|.{32})$/.test(id)
            ? 'android'
            : /^(3F|.{18}$)/.test(id)
                ? 'desktop'
                : 'unknown';
/** Upserts a receipt in the message */
export const updateMessageWithReceipt = (msg, receipt) => {
    msg.userReceipt = msg.userReceipt || [];
    const recp = msg.userReceipt.find(m => m.userJid === receipt.userJid);
    if (recp) {
        Object.assign(recp, receipt);
    }
    else {
        msg.userReceipt.push(receipt);
    }
};
/** Update the message with a new reaction */
export const updateMessageWithReaction = (msg, reaction) => {
    const authorID = getKeyAuthor(reaction.key);
    const reactions = (msg.reactions || []).filter(r => getKeyAuthor(r.key) !== authorID);
    reaction.text = reaction.text || '';
    reactions.push(reaction);
    msg.reactions = reactions;
};
/** Update the message with a new poll update */
export const updateMessageWithPollUpdate = (msg, update) => {
    const authorID = getKeyAuthor(update.pollUpdateMessageKey);
    const reactions = (msg.pollUpdates || []).filter(r => getKeyAuthor(r.pollUpdateMessageKey) !== authorID);
    if (update.vote?.selectedOptions?.length) {
        reactions.push(update);
    }
    msg.pollUpdates = reactions;
};
/** Update the message with a new event response */
export const updateMessageWithEventResponse = (msg, update) => {
    const authorID = getKeyAuthor(update.eventResponseMessageKey);
    const responses = (msg.eventResponses || []).filter(r => getKeyAuthor(r.eventResponseMessageKey) !== authorID);
    responses.push(update);
    msg.eventResponses = responses;
};
/**
 * Aggregates all poll updates in a poll.
 * @param msg the poll creation message
 * @param meId your jid
 * @returns A list of options & their voters
 */
export function getAggregateVotesInPollMessage({ message, pollUpdates }, meId) {
    const opts = message?.pollCreationMessage?.options ||
        message?.pollCreationMessageV2?.options ||
        message?.pollCreationMessageV3?.options ||
        message?.pollCreationMessageV5?.options ||
        message?.pollCreationMessageV6?.options ||
        [];
    const voteHashMap = opts.reduce((acc, opt) => {
        const hash = sha256(Buffer.from(opt.optionName || '')).toString('base64');
        acc[hash] = {
            name: opt.optionName || '',
            voters: []
        };
        return acc;
    }, {});
    for (const update of pollUpdates || []) {
        const { vote } = update;
        if (!vote) {
            continue;
        }
        for (const option of vote.selectedOptions || []) {
            const hash = Buffer.from(option).toString('base64');
            let data = voteHashMap[hash];
            if (!data) {
                voteHashMap[hash] = {
                    name: 'Unknown',
                    voters: []
                };
                data = voteHashMap[hash];
            }
            voteHashMap[hash].voters.push(getKeyAuthor(update.pollUpdateMessageKey, meId));
        }
    }
    return Object.values(voteHashMap);
}
const EVENT_RESPONSE_NAMES = {
    [proto.Message.EventResponseMessage.EventResponseType.GOING]: 'GOING',
    [proto.Message.EventResponseMessage.EventResponseType.NOT_GOING]: 'NOT_GOING',
    [proto.Message.EventResponseMessage.EventResponseType.MAYBE]: 'MAYBE'
};
/**
 * Aggregates all event responses in an event message.
 * @param msg the event creation message
 * @param meId your jid
 * @returns A list of response types & their responders
 */
export function getAggregateResponsesInEventMessage({ eventResponses }, meId) {
    const responseMap = {};
    for (const type of Object.values(EVENT_RESPONSE_NAMES)) {
        responseMap[type] = {
            response: type,
            responders: []
        };
    }
    for (const update of (eventResponses || [])) {
        const responseType = (update.response ?? update.eventResponseMessage)?.response;
        const name = responseType === null || responseType === undefined ? undefined : EVENT_RESPONSE_NAMES[responseType];
        if (name) {
            responseMap[name].responders.push(getKeyAuthor(update.eventResponseMessageKey, meId));
        }
    }
    return Object.values(responseMap);
}
/** Given a list of message keys, aggregates them by chat & sender. Useful for sending read receipts in bulk */
export const aggregateMessageKeysNotFromMe = (keys) => {
    const keyMap = {};
    for (const { remoteJid, id, participant, fromMe } of keys) {
        if (!fromMe) {
            const uqKey = `${remoteJid}:${participant || ''}`;
            if (!keyMap[uqKey]) {
                keyMap[uqKey] = {
                    jid: remoteJid,
                    participant: participant,
                    messageIds: []
                };
            }
            keyMap[uqKey].messageIds.push(id);
        }
    }
    return Object.values(keyMap);
};
const REUPLOAD_REQUIRED_STATUS = [410, 404];
/**
 * Downloads the given message. Throws an error if it's not a media message
 */
export const downloadMediaMessage = async (message, type, options, ctx) => {
    const result = await downloadMsg().catch(async (error) => {
        // the media fetch throws a Boom, which carries the HTTP status on output.statusCode
        const status = error?.output?.statusCode ?? error?.status;
        if (ctx && typeof status === 'number' && REUPLOAD_REQUIRED_STATUS.includes(status)) {
            ctx.logger.info({ key: message.key }, 'sending reupload media request...');
            // request reupload
            message = await ctx.reuploadRequest(message);
            const result = await downloadMsg();
            return result;
        }
        throw error;
    });
    return result;
    async function downloadMsg() {
        const mContent = extractMessageContent(message.message);
        if (!mContent) {
            throw new Boom('No message present', { statusCode: 400, data: message });
        }
        const contentType = getContentType(mContent);
        let mediaType = contentType?.replace('Message', '');
        const media = mContent[contentType];
        let download;
        const stickerPack = contentType === 'stickerPackMessage' ? mContent.stickerPackMessage : undefined;
        if (stickerPack) {
            // the pack's ZIP has only a directPath; its thumbnail shares the media key but has its own HKDF info
            download = stickerPack;
            mediaType = 'sticker-pack';
        }
        else if (!media || typeof media !== 'object' || (!('url' in media) && !('thumbnailDirectPath' in media))) {
            throw new Boom(`"${contentType}" message is not a media message`);
        }
        else if ('thumbnailDirectPath' in media && !('url' in media)) {
            download = {
                directPath: media.thumbnailDirectPath,
                mediaKey: media.mediaKey
            };
            mediaType = 'thumbnail-link';
        }
        else {
            download = media;
        }
        const stream = await downloadContentFromMessage(download, mediaType, options);
        if (type === 'buffer') {
            const bufferArray = [];
            for await (const chunk of stream) {
                bufferArray.push(chunk);
            }
            return Buffer.concat(bufferArray);
        }
        return stream;
    }
};
/** Checks whether the given message is a media message; if it is returns the inner content */
export const assertMediaContent = (content) => {
    content = extractMessageContent(content);
    const mediaContent = content?.documentMessage ||
        content?.imageMessage ||
        content?.videoMessage ||
        content?.audioMessage ||
        content?.stickerMessage;
    if (!mediaContent) {
        throw new Boom('given message is not a media message', { statusCode: 400, data: content });
    }
    return mediaContent;
};
