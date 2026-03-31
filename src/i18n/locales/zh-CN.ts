import { zhCNNavMessages } from "../domains/nav/zh-CN";
import { zhCNHomeMessages } from "../domains/home/zh-CN";
import { zhCNQuickPanelMessages } from "../domains/quickPanel/zh-CN";
import { zhCNCommonMessages } from "../domains/common/zh-CN";
import { zhCNConnectionsMessages } from "../domains/connections/zh-CN";
import { zhCNConnectionDialogMessages } from "../domains/connectionDialog/zh-CN";
import { zhCNConnectionDetailsMessages } from "../domains/connectionDetails/zh-CN";
import { zhCNConnectionEditorMessages } from "../domains/connectionEditor/zh-CN";
import { zhCNConnectionPageMessages } from "../domains/connectionPage/zh-CN";
import { zhCNFolderEditorMessages } from "../domains/folderEditor/zh-CN";
import { zhCNSettingsMessages } from "../domains/settings/zh-CN";
import { zhCNWorkspaceMessages } from "../domains/workspace/zh-CN";
import { zhCNWorkspaceFilesMessages } from "../domains/workspaceFiles/zh-CN";
import { zhCNWorkspaceScriptsMessages } from "../domains/workspaceScripts/zh-CN";
import { zhCNWorkspaceForwardMessages } from "../domains/workspaceForward/zh-CN";
import { zhCNTaskPageMessages } from "../domains/taskPage/zh-CN";
import { zhCNWorkspaceSessionToolsMessages } from "../domains/workspaceSessionTools/zh-CN";
import { zhCNScriptsMessages } from "../domains/scripts/zh-CN";
import { zhCNThemeMessages } from "../domains/theme/zh-CN";
import { zhCNThemeSettingsMessages } from "../domains/themeSettings/zh-CN";
import { zhCNTitleBarMessages } from "../domains/titleBar/zh-CN";
import { zhCNTerminalSettingsMessages } from "../domains/terminalSettings/zh-CN";
import { zhCNUiMessages } from "../domains/ui/zh-CN";
import { zhCNFormMessages } from "../domains/form/zh-CN";

export const zhCNMessages = {
  ...zhCNNavMessages,
  ...zhCNHomeMessages,
  ...zhCNQuickPanelMessages,
  ...zhCNCommonMessages,
  ...zhCNConnectionsMessages,
  ...zhCNConnectionDialogMessages,
  ...zhCNConnectionDetailsMessages,
  ...zhCNConnectionEditorMessages,
  ...zhCNConnectionPageMessages,
  ...zhCNFolderEditorMessages,
  ...zhCNSettingsMessages,
  ...zhCNWorkspaceMessages,
  ...zhCNWorkspaceFilesMessages,
  ...zhCNWorkspaceScriptsMessages,
  ...zhCNWorkspaceForwardMessages,
  ...zhCNWorkspaceSessionToolsMessages,
  ...zhCNTaskPageMessages,
  ...zhCNScriptsMessages,
  ...zhCNThemeMessages,
  ...zhCNThemeSettingsMessages,
  ...zhCNTitleBarMessages,
  ...zhCNTerminalSettingsMessages,
  ...zhCNUiMessages,
  ...zhCNFormMessages,
} as const;
