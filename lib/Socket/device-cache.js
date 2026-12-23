import { jidEncode } from '../WABinary/index.js';
// Hosted devices share their account's roster. A phone number and a LID
// with the same digits belong to separate namespaces.
export const deviceCacheKey = ({ user, server }) => jidEncode(user, server === 'hosted.lid' ? 'lid' : server === 'hosted' || server === 'c.us' ? 's.whatsapp.net' : server);
export const matchesDeviceRoster = (key, devices) => Array.isArray(devices) && devices.every(device => device && deviceCacheKey(device) === key);
