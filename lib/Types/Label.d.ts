import type { proto } from 'protococktail';
export interface Label {
    /** Label uniq ID */
    id: string;
    /** Label name */
    name: string;
    /** Label color ID */
    color: number;
    /** Is label has been deleted */
    deleted: boolean;
    /** WhatsApp has 5 predefined labels (New customer, New order & etc) */
    predefinedId?: string;
    /** Kind of list the label is, such as a custom label, favorites or unread */
    type?: proto.SyncActionValue.LabelEditAction.ListType;
    /** Whether the list is turned on */
    isActive?: boolean;
    /** Whether WhatsApp manages the label, so it can't be edited */
    isImmutable?: boolean;
    /** Position of the label in the list order */
    orderIndex?: number;
}
export interface LabelActionBody {
    id: string;
    /** Label name */
    name?: string;
    /** Label color ID */
    color?: number;
    /** Is label has been deleted */
    deleted?: boolean;
    /** WhatsApp has 5 predefined labels (New customer, New order & etc) */
    predefinedId?: number;
}
/** WhatsApp has 20 predefined colors */
export declare enum LabelColor {
    Color1 = 0,
    Color2 = 1,
    Color3 = 2,
    Color4 = 3,
    Color5 = 4,
    Color6 = 5,
    Color7 = 6,
    Color8 = 7,
    Color9 = 8,
    Color10 = 9,
    Color11 = 10,
    Color12 = 11,
    Color13 = 12,
    Color14 = 13,
    Color15 = 14,
    Color16 = 15,
    Color17 = 16,
    Color18 = 17,
    Color19 = 18,
    Color20 = 19
}
