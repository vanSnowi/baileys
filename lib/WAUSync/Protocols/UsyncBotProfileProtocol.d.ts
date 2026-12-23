import type { USyncQueryProtocol } from '../../Types/USync.js';
import { type BinaryNode } from '../../WABinary/index.js';
import { USyncUser } from '../USyncUser.js';
export type BotProfileCommand = {
    name: string;
    description: string;
};
export type BotProfileInfo = {
    jid: string;
    name: string;
    attributes: string;
    description: string;
    category: string;
    isDefault: boolean;
    prompts: string[];
    personaId: string;
    commands: BotProfileCommand[];
    commandsDescription: string;
};
export declare class USyncBotProfileProtocol implements USyncQueryProtocol {
    name: string;
    getQueryElement(): BinaryNode;
    getUserElement(user: USyncUser): BinaryNode;
    /**
     * Parses this protocol's own `<bot>` node, so `<profile>` is a direct child.
     *
     * The server returns an empty `<bot/>` for bots without a public profile. For that node this
     * returns `null`, which `USyncQuery.parseUSyncQueryResult` drops, so the user entry has no `bot`
     * key. The public signature stays `BotProfileInfo` to keep the published API unchanged.
     */
    parser(node: BinaryNode): BotProfileInfo;
}
