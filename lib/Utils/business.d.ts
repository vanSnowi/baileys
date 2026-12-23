import type { CatalogCollection, OrderDetails, Product, ProductCreate, ProductUpdate, WAMediaUpload, WAMediaUploadFunction } from '../Types/index.js';
import { type BinaryNode } from '../WABinary/index.js';
export declare const parseCatalogNode: (node: BinaryNode) => {
    products: Product[];
    nextPageCursor: string | undefined;
};
/** A product as the catalog GraphQL queries return it (WAWebBizParseProductGraphql) */
export type GraphQLCatalogProduct = {
    id: string;
    retailer_id?: string | null;
    is_hidden?: boolean | string | null;
    name?: string | null;
    description?: string | null;
    url?: string | null;
    currency?: string | null;
    price?: string | number | null;
    status_info?: {
        status?: string | null;
        can_appeal?: boolean | string | null;
    } | null;
    media?: {
        images?: {
            original_image_url?: string | null;
            request_image_url?: string | null;
        }[] | null;
    } | null;
};
/** Response of WAWebQueryCatalogQuery (`xwa_product_catalog_get_product_catalog`) */
export type GraphQLCatalogResponse = {
    product_catalog?: {
        products?: GraphQLCatalogProduct[] | null;
        paging?: {
            before?: string | null;
            after?: string | null;
        } | null;
    } | null;
} | null;
/** Response of WAWebQueryProductCollectionsQuery (`xwa_product_catalog_get_collections`) */
export type GraphQLCollectionsResponse = {
    collections?: {
        id: string;
        name?: string | null;
        status_info?: {
            status?: string | null;
            can_appeal?: boolean | string | null;
        } | null;
        products?: GraphQLCatalogProduct[] | null;
    }[] | null;
} | null;
export declare const parseProductGraphQL: (product: GraphQLCatalogProduct) => Product;
/** `product_info` of the catalog add/edit mutations (WAWebBizCatalogManagementParseProductGraphql.productModelToGraphQLInput) */
export type GraphQLProductInfo = {
    name: string;
    media: {
        image: {
            url: string;
        }[];
    };
    is_hidden?: boolean;
    description?: string;
    url?: string;
    retailer_id?: string;
    currency?: string;
    price?: string;
    compliance_info?: {
        country_code_origin: string;
    };
    compliance_category?: 'COUNTRY_ORIGIN_EXEMPT';
};
/** Response of WAWebBizCatalogManagementAddProductMutation / EditProductMutation */
export type GraphQLProductMutationResponse = {
    xfb_whatsapp_catalog_add_product?: {
        product?: GraphQLCatalogProduct | null;
    } | null;
    xfb_whatsapp_catalog_edit_product?: {
        product?: GraphQLCatalogProduct | null;
    } | null;
};
/** Response of WAWebBizCatalogManagementDeleteProductMutation */
export type GraphQLProductDeleteResponse = {
    xfb_whatsapp_catalog_delete_product?: {
        deleted_count?: number | null;
    } | null;
};
/** Builds `product_info` from a product whose images were already uploaded */
export declare const toProductGraphQLInput: (product: ProductCreate | ProductUpdate) => GraphQLProductInfo;
export declare const parseCatalogGraphQL: (response: GraphQLCatalogResponse) => {
    products: Product[];
    nextPageCursor: string | undefined;
};
export declare const parseCollectionsGraphQL: (response: GraphQLCollectionsResponse) => {
    collections: CatalogCollection[];
};
export declare const parseCollectionsNode: (node: BinaryNode) => {
    collections: CatalogCollection[];
};
export declare const parseOrderDetailsNode: (node: BinaryNode) => OrderDetails;
export declare const toProductNode: (productId: string | undefined, product: ProductCreate | ProductUpdate) => BinaryNode;
export declare const parseProductNode: (productNode: BinaryNode) => Product;
/**
 * Uploads images not already uploaded to WA's servers
 */
export declare function uploadingNecessaryImagesOfProduct<T extends ProductUpdate | ProductCreate>(product: T, waUploadToServer: WAMediaUploadFunction, timeoutMs?: number): Promise<T>;
/**
 * Uploads images not already uploaded to WA's servers
 */
export declare const uploadingNecessaryImages: (images: WAMediaUpload[], waUploadToServer: WAMediaUploadFunction, timeoutMs?: number) => Promise<{
    url: string;
}[]>;
