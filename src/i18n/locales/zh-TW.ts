import { zhTWNavMessages } from "../domains/nav/zh-TW";
import { zhTWHomeMessages } from "../domains/home/zh-TW";
import { zhTWQuickPanelMessages } from "../domains/quickPanel/zh-TW";
import { zhTWCommonMessages } from "../domains/common/zh-TW";
import { zhTWConnectionsMessages } from "../domains/connections/zh-TW";
import { zhTWConnectionDialogMessages } from "../domains/connectionDialog/zh-TW";
import { zhTWConnectionDetailsMessages } from "../domains/connectionDetails/zh-TW";
import { zhTWConnectionEditorMessages } from "../domains/connectionEditor/zh-TW";
import { zhTWConnectionPageMessages } from "../domains/connectionPage/zh-TW";
import { zhTWFolderEditorMessages } from "../domains/folderEditor/zh-TW";
import { zhTWSettingsMessages } from "../domains/settings/zh-TW";
import { zhTWWorkspaceMessages } from "../domains/workspace/zh-TW";
import { zhTWWorkspaceFilesMessages } from "../domains/workspaceFiles/zh-TW";
import { zhTWWorkspaceScriptsMessages } from "../domains/workspaceScripts/zh-TW";
import { zhTWWorkspaceForwardMessages } from "../domains/workspaceForward/zh-TW";
import { zhTWTaskPageMessages } from "../domains/taskPage/zh-TW";
import { zhTWWorkspaceSessionToolsMessages } from "../domains/workspaceSessionTools/zh-TW";
import { zhTWScriptsMessages } from "../domains/scripts/zh-TW";
import { zhTWThemeMessages } from "../domains/theme/zh-TW";
import { zhTWThemeSettingsMessages } from "../domains/themeSettings/zh-TW";
import { zhTWTitleBarMessages } from "../domains/titleBar/zh-TW";
import { zhTWTerminalSettingsMessages } from "../domains/terminalSettings/zh-TW";
import { zhTWUiMessages } from "../domains/ui/zh-TW";
import { zhTWFormMessages } from "../domains/form/zh-TW";

export const zhTWMessages = {
  ...zhTWNavMessages,
  ...zhTWHomeMessages,
  ...zhTWQuickPanelMessages,
  ...zhTWCommonMessages,
  ...zhTWConnectionsMessages,
  ...zhTWConnectionDialogMessages,
  ...zhTWConnectionDetailsMessages,
  ...zhTWConnectionEditorMessages,
  ...zhTWConnectionPageMessages,
  ...zhTWFolderEditorMessages,
  ...zhTWSettingsMessages,
  ...zhTWWorkspaceMessages,
  ...zhTWWorkspaceFilesMessages,
  ...zhTWWorkspaceScriptsMessages,
  ...zhTWWorkspaceForwardMessages,
  ...zhTWWorkspaceSessionToolsMessages,
  ...zhTWTaskPageMessages,
  ...zhTWScriptsMessages,
  ...zhTWThemeMessages,
  ...zhTWThemeSettingsMessages,
  ...zhTWTitleBarMessages,
  ...zhTWTerminalSettingsMessages,
  ...zhTWUiMessages,
  ...zhTWFormMessages,
} as const;
