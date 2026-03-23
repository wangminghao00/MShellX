export const DEFAULT_TREE_PANEL_WIDTH = 200;
export const MIN_TREE_PANEL_WIDTH = 160;
export const MAX_TREE_PANEL_WIDTH = 420;
export const TREE_RESIZE_HANDLE_WIDTH = 8;
export const MIN_FILE_LIST_WIDTH = 340;
export const MAX_EDITABLE_FILE_SIZE = 512 * 1024;

export type PanelMode = "files" | "scripts";

export type RemoteFileEditorState = {
  path: string;
  name: string;
  content: string;
  dirty: boolean;
  loading: boolean;
  saving: boolean;
};

export function clampWorkspaceTreePanelWidth(
  nextWidth: number,
  containerWidth: number,
) {
  const maxByContainer =
    containerWidth > 0
      ? Math.max(
          MIN_TREE_PANEL_WIDTH,
          containerWidth - MIN_FILE_LIST_WIDTH - TREE_RESIZE_HANDLE_WIDTH,
        )
      : MAX_TREE_PANEL_WIDTH;
  const maxWidth = Math.min(MAX_TREE_PANEL_WIDTH, maxByContainer);
  return Math.min(Math.max(nextWidth, MIN_TREE_PANEL_WIDTH), maxWidth);
}
