import { proto } from 'protococktail';
import type { InteractiveMessageOptions, InteractiveResponse, ListOptions, ListSection, NativeFlowButton, NativeFlowResponseOptions, ReplyButton, ReplyButtonsOptions, TemplateButton, TemplateOptions, WAMediaUpload, WAMessage, WAMessageContent } from '../Types/index.js';
import { type BinaryNode } from '../WABinary/index.js';
import type { ILogger } from './logger.js';
/** Uploads one media item and returns the message content holding it */
export type InteractiveMediaPreparer = (media: {
    image: WAMediaUpload;
} | {
    video: WAMediaUpload;
} | {
    document: WAMediaUpload;
    mimetype: string;
    fileName?: string;
}) => Promise<WAMessageContent>;
/** Builds the proto of one native flow button */
export declare const buildNativeFlowButton: (button: NativeFlowButton) => proto.Message.InteractiveMessage.NativeFlowMessage.INativeFlowButton;
/** Builds an `interactiveMessage` the way WA Web expects to render it */
export declare const buildInteractiveMessage: (options: InteractiveMessageOptions, prepareMedia: InteractiveMediaPreparer, logger?: ILogger) => Promise<proto.Message.IInteractiveMessage>;
export declare const patchInteractiveMessageForDevice: (message: proto.IMessage, recipientJid: string) => proto.IMessage;
/**
 * Builds the message content for `interactive`.
 *
 * With the default `copyButtonFormat: 'auto'`, this returns `{ interactiveMessage }` and 1:1 sends apply
 * {@link patchInteractiveMessageForDevice} per device. Explicit `'offer'`, `'wrapped'` and `'interactive'`
 * modes send one uniform payload to every device instead.
 */
export declare const buildInteractiveContent: (options: InteractiveMessageOptions, prepareMedia: InteractiveMediaPreparer, logger?: ILogger) => Promise<WAMessageContent>;
/** Reply buttons as an interactive message with native flow quick replies, the one form every client renders */
export declare const replyButtonsToInteractive: (options: ReplyButtonsOptions) => InteractiveMessageOptions;
/**
 * @deprecated Baileys no longer builds a raw `buttonsMessage` for reply buttons. Always throws.
 * Send `replyButtons`, which goes out as native flow quick replies ({@link replyButtonsToInteractive}).
 */
export declare const buildButtonsMessage: (options: ReplyButtonsOptions, prepareMedia: InteractiveMediaPreparer) => Promise<proto.Message.IButtonsMessage>;
/**
 * @deprecated Baileys no longer builds a raw `buttonsMessage`. Always throws. Send `replyButtons` instead.
 */
export declare const buildReplyButtons: (buttons: ReplyButton[]) => proto.Message.ButtonsMessage.IButton[];
/** Builds a `templateMessage` with a hydrated four-row template */
export declare const buildTemplateMessage: (options: TemplateOptions, prepareMedia: InteractiveMediaPreparer) => Promise<proto.Message.ITemplateMessage>;
/** Builds a single-select `listMessage` */
export declare const buildListMessage: (options: ListOptions) => proto.Message.IListMessage;
/** Builds `hydratedButtons` from template buttons */
export declare const buildTemplateButtons: (buttons: TemplateButton[]) => proto.IHydratedTemplateButton[];
/** Builds `listMessage.sections` from list sections */
export declare const buildListSections: (sections: ListSection[]) => proto.Message.ListMessage.ISection[];
/** Builds an `interactiveResponseMessage` answering a native flow */
export declare const buildNativeFlowResponse: (options: NativeFlowResponseOptions) => proto.Message.IInteractiveResponseMessage;
/**
 * Native flow name for the `<biz>` node: always `mixed` for an interactive message. WA Web accepts
 * `mixed` for any button set (WAWebE2EProtoUtils.isValidNativeFlowName) and still validates each flow
 * from the buttons themselves.
 */
export declare const getNativeFlowName: (content: WAMessageContent | null | undefined) => string | undefined;
/**
 * The `<biz>` node WhatsApp requires next to an outgoing list or interactive message,
 * decided in one place for every send path. Each type gets the node WA Web reads on receive
 * (WAWebHandleMsgParser, WAWebHandleMsgValidate):
 *
 * - interactive message: `<biz><interactive type="native_flow" v="1"><native_flow v="9" name="mixed"/></interactive></biz>`,
 *   named by {@link getNativeFlowName}. WA Web omits `v` on `<native_flow>`, but receivers show no buttons
 *   without `v="9"`.
 * - list: `<biz><list type="product_list" v="2"/></biz>`, for every list type. Receivers drop a list without the
 *   node, and the server does not deliver one sent with `type="single_select"` (it can answer with error 405).
 *
 * Returns `undefined` for every other message, templates included: they render only with an `<hsm>`
 * node the server adds for Business API senders.
 */
export declare const getBizNodeForMessage: (message: WAMessageContent | null | undefined) => BinaryNode | undefined;
/**
 * Reads the choice a user made on buttons, a list, a template, a carousel or a native flow.
 * Accepts a full message from `messages.upsert` or its `message` content.
 * Returns `undefined` when the message is not such a reply.
 */
export declare const getInteractiveResponse: (message: WAMessage | proto.IWebMessageInfo | WAMessageContent | null | undefined) => InteractiveResponse | undefined;
