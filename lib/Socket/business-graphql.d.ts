import type { EventEmitter } from 'node:events';
import type { SocketConfig } from '../Types/index.js';
import type { ILogger } from '../Utils/logger.js';
import { type BinaryNode } from '../WABinary/index.js';
/** WAWebGraphQLConstants.generateFacebookGraphqlEndpoint */
export declare const FACEBOOK_GRAPHQL_ENDPOINT = "https://graph.facebook.com/graphql";
export type BusinessAccessToken = {
    token: string;
    /** `business_person` id, sent as the mutation's `actor_id` */
    actorId: string;
};
export type FacebookGraphQLError = {
    code?: number;
    message?: string;
};
/** WAWebFetchAdAccountToken.hasGraphQLAuthError, plus HTTP 401/403 */
export declare const isFacebookGraphQLAuthError: (error: unknown) => boolean;
/** WASmaxBizAccessTokenRequestSilentNonceRPC */
export declare const makeSilentNonceRequest: () => BinaryNode;
/** WASmaxBizCtwaAdAccountGetAccessTokenAndSessionCookiesRPC */
export declare const makeAccessTokenRequest: (nonce: string) => BinaryNode;
export declare const parseAccessTokenResponse: (node: BinaryNode) => BusinessAccessToken;
type BusinessGraphQLDeps = {
    query: (node: BinaryNode, timeoutMs?: number) => Promise<BinaryNode>;
    ws: EventEmitter;
    getMeId: () => string | undefined;
    logger: ILogger;
    config: Pick<SocketConfig, 'options' | 'fetchAgent'>;
};
/**
 * Catalog writes go to Facebook's GraphQL API with the business's ad account token, as
 * WA Web does (WAWebBizCatalogManagementAddProduct and friends). The token comes from two
 * IQs with a server push in between (WAWebFetchAdAccountToken):
 * a silent nonce request (smax 118), a `wa_ad_account_nonce` business notification, and the
 * nonce exchange (smax 104) that returns `access_token` and `business_person`.
 */
export declare const makeBusinessGraphQLClient: ({ query, ws, getMeId, logger, config }: BusinessGraphQLDeps) => {
    getAccessToken: () => Promise<BusinessAccessToken>;
    invalidateAccessToken: (token: BusinessAccessToken) => void;
    executeCatalogMutation: <T>(docId: string, input: Record<string, unknown>) => Promise<T>;
};
export {};
