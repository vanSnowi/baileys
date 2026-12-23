/**
 * Codes WhatsApp sends when a username or username key request fails (WAWebUsernameErrorUtils).
 * Baileys puts them on the thrown `Boom` as `output.statusCode`.
 */
export var UsernameErrorCode;
(function (UsernameErrorCode) {
    UsernameErrorCode[UsernameErrorCode["NOT_AVAILABLE"] = 40601] = "NOT_AVAILABLE";
    UsernameErrorCode[UsernameErrorCode["SET_OVER_LIMIT"] = 40602] = "SET_OVER_LIMIT";
    UsernameErrorCode[UsernameErrorCode["CHANGE_BLOCKED"] = 40603] = "CHANGE_BLOCKED";
    UsernameErrorCode[UsernameErrorCode["KEY_REQUESTOR_RATE_LIMITED"] = 42901] = "KEY_REQUESTOR_RATE_LIMITED";
    UsernameErrorCode[UsernameErrorCode["KEY_REQUESTEE_RATE_LIMITED"] = 42902] = "KEY_REQUESTEE_RATE_LIMITED";
})(UsernameErrorCode || (UsernameErrorCode = {}));
