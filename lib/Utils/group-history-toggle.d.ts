import { proto } from 'protococktail';
/** app state index name, `WAWebSyncdConst.Actions.GroupHistoryToggle` */
export declare const GROUP_HISTORY_TOGGLE_ACTION = "group_history_toggle";
/** `SyncActionValue.GroupHistoryToggleAction.GroupHistoryToggleMode` */
export declare const GroupHistoryToggleMode: {
    readonly UNKNOWN: 0;
    readonly ON: 1;
    readonly OFF: 2;
};
export type GroupHistoryToggleAction = proto.SyncActionValue.IGroupHistoryToggleAction;
/** protococktail has `SyncActionValue.groupHistoryToggleAction` (field 97) since 2.1057788672.0 */
export type SyncActionValueWithGroupHistoryToggle = proto.ISyncActionValue;
export declare const decodeSyncActionData: (bytes: Uint8Array) => proto.ISyncActionData;
export declare const encodeSyncActionData: (data: proto.ISyncActionData) => Uint8Array;
