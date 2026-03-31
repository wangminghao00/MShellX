import { enUSNavMessages } from "../domains/nav/en-US";
import { enUSHomeMessages } from "../domains/home/en-US";
import { enUSQuickPanelMessages } from "../domains/quickPanel/en-US";
import { enUSCommonMessages } from "../domains/common/en-US";
import { enUSConnectionsMessages } from "../domains/connections/en-US";
import { enUSConnectionDialogMessages } from "../domains/connectionDialog/en-US";
import { enUSConnectionDetailsMessages } from "../domains/connectionDetails/en-US";
import { enUSConnectionEditorMessages } from "../domains/connectionEditor/en-US";
import { enUSConnectionPageMessages } from "../domains/connectionPage/en-US";
import { enUSFolderEditorMessages } from "../domains/folderEditor/en-US";
import { enUSSettingsMessages } from "../domains/settings/en-US";
import { enUSWorkspaceMessages } from "../domains/workspace/en-US";
import { enUSWorkspaceFilesMessages } from "../domains/workspaceFiles/en-US";
import { enUSWorkspaceScriptsMessages } from "../domains/workspaceScripts/en-US";
import { enUSWorkspaceForwardMessages } from "../domains/workspaceForward/en-US";
import { enUSTaskPageMessages } from "../domains/taskPage/en-US";
import { enUSWorkspaceSessionToolsMessages } from "../domains/workspaceSessionTools/en-US";
import { enUSScriptsMessages } from "../domains/scripts/en-US";
import { enUSThemeMessages } from "../domains/theme/en-US";
import { enUSThemeSettingsMessages } from "../domains/themeSettings/en-US";
import { enUSTitleBarMessages } from "../domains/titleBar/en-US";
import { enUSTerminalSettingsMessages } from "../domains/terminalSettings/en-US";
import { enUSUiMessages } from "../domains/ui/en-US";
import { enUSFormMessages } from "../domains/form/en-US";

export const enUSMessages = {
  ...enUSNavMessages,
  ...enUSHomeMessages,
  ...enUSQuickPanelMessages,
  ...enUSCommonMessages,
  ...enUSConnectionsMessages,
  ...enUSConnectionDialogMessages,
  ...enUSConnectionDetailsMessages,
  ...enUSConnectionEditorMessages,
  ...enUSConnectionPageMessages,
  ...enUSFolderEditorMessages,
  ...enUSSettingsMessages,
  ...enUSWorkspaceMessages,
  ...enUSWorkspaceFilesMessages,
  ...enUSWorkspaceScriptsMessages,
  ...enUSWorkspaceForwardMessages,
  ...enUSWorkspaceSessionToolsMessages,
  ...enUSTaskPageMessages,
  ...enUSScriptsMessages,
  ...enUSThemeMessages,
  ...enUSThemeSettingsMessages,
  ...enUSTitleBarMessages,
  ...enUSTerminalSettingsMessages,
  ...enUSUiMessages,
  ...enUSFormMessages,
} as const;
