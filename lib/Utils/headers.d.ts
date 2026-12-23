/** Any form of `HeadersInit` as a plain object with lower-case names, for APIs that don't take `Headers` */
export declare const toHeaderRecord: (headers: HeadersInit | undefined) => Record<string, string>;
/** The headers for a request to `to` that `from` led to: credentials stay with the origin they were given for */
export declare const headersForRedirect: (headers: HeadersInit | undefined, from: string | URL, to: string | URL) => Headers;
