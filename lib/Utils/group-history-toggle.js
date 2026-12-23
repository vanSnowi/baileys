import { proto } from 'protococktail';
/** app state index name, `WAWebSyncdConst.Actions.GroupHistoryToggle` */
export const GROUP_HISTORY_TOGGLE_ACTION = 'group_history_toggle';
/** `SyncActionValue.GroupHistoryToggleAction.GroupHistoryToggleMode` */
export const GroupHistoryToggleMode = {
    UNKNOWN: 0,
    ON: 1,
    OFF: 2
};
export const decodeSyncActionData = (bytes) => proto.SyncActionData.decode(bytes);
export const encodeSyncActionData = (data) => proto.SyncActionData.encode(data).finish();
