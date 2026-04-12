import { zhCNNavMessages } from "../domains/nav/zh-CN";
import { zhCNHomeMessages } from "../domains/home/zh-CN";
import { zhCNQuickPanelMessages } from "../domains/quickPanel/zh-CN";
import { zhCNCommonMessages } from "../domains/common/zh-CN";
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
import { zhCNAiAssistantMessages } from "../domains/aiAssistant/zh-CN";
import { zhCNAiSettingsMessages } from "../domains/aiSettings/zh-CN";
import { homeScreenLocaleOverrides } from "../overrides/homeScreen";
import { scriptsPageLocaleOverrides } from "../overrides/scriptsPage";
import { taskPageLocaleOverrides } from "../overrides/taskPage";
import { taskDetailsLocaleOverrides } from "../overrides/taskDetails";
import { workspaceLocaleOverrides } from "../overrides/workspace";
import { desktopSessionLocaleOverrides } from "../overrides/desktopSession";
import { workspaceForwardLocaleOverrides } from "../overrides/workspaceForward";
import { workspaceSpeedTestLocaleOverrides } from "../overrides/workspaceSpeedTest";
import { desktopSessionViewLocaleOverrides } from "../overrides/desktopSessionView";
import { desktopSessionSidebarLocaleOverrides } from "../overrides/desktopSessionSidebar";
import { workspaceRightPanelLocaleOverrides } from "../overrides/workspaceRightPanel";
import { workspaceScriptsLocaleOverrides } from "../overrides/workspaceScripts";
import { workspaceTerminalsLocaleOverrides } from "../overrides/workspaceTerminals";
import { workspaceRuntimeLocaleOverrides } from "../overrides/workspaceRuntime";
import { workspaceTransferLocaleOverrides } from "../overrides/workspaceTransfer";
import { helpSettingsLocaleOverrides } from "../overrides/helpSettings";
import { terminalPanelLocaleOverrides } from "../overrides/terminalPanel";
import { systemSettingsLocaleOverrides } from "../overrides/systemSettings";
import { workspaceFilePanelStateLocaleOverrides } from "../overrides/workspaceFilePanelState";
import { titleBarLocaleOverrides } from "../overrides/titleBar";
import { themeLocaleOverrides } from "../overrides/theme";

const locale = "zh-CN" as const;

export const zhCNMessages = {
  ...zhCNNavMessages,
  ...zhCNHomeMessages,
  ...zhCNQuickPanelMessages,
  ...zhCNCommonMessages,
  ...zhCNConnectionDetailsMessages,
  ...zhCNConnectionEditorMessages,
  ...zhCNConnectionPageMessages,
  ...zhCNFolderEditorMessages,
  ...zhCNSettingsMessages,
  workspace: {
    ...zhCNWorkspaceMessages.workspace,
    ...workspaceLocaleOverrides[locale].workspace,
  },
  ...zhCNWorkspaceFilesMessages,
  workspaceScripts: {
    ...zhCNWorkspaceScriptsMessages.workspaceScripts,
    ...workspaceScriptsLocaleOverrides[locale].workspaceScripts,
  },
  workspaceForward: {
    ...zhCNWorkspaceForwardMessages.workspaceForward,
    ...workspaceForwardLocaleOverrides[locale].workspaceForward,
  },
  ...zhCNWorkspaceSessionToolsMessages,
  taskPage: {
    ...zhCNTaskPageMessages.taskPage,
    ...taskPageLocaleOverrides[locale].taskPage,
  },
  ...zhCNScriptsMessages,
  theme: {
    ...zhCNThemeMessages.theme,
    ...themeLocaleOverrides[locale].theme,
  },
  ...zhCNThemeSettingsMessages,
  titleBar: {
    ...zhCNTitleBarMessages.titleBar,
    ...titleBarLocaleOverrides[locale].titleBar,
  },
  ...zhCNTerminalSettingsMessages,
  ...zhCNAiAssistantMessages,
  ...zhCNAiSettingsMessages,
  ...zhCNUiMessages,
  ...zhCNFormMessages,
  ...homeScreenLocaleOverrides[locale],
  ...scriptsPageLocaleOverrides[locale],
  ...taskDetailsLocaleOverrides[locale],
  ...desktopSessionLocaleOverrides[locale],
  ...workspaceSpeedTestLocaleOverrides[locale],
  ...desktopSessionViewLocaleOverrides[locale],
  ...desktopSessionSidebarLocaleOverrides[locale],
  ...workspaceRightPanelLocaleOverrides[locale],
  ...workspaceTerminalsLocaleOverrides[locale],
  ...workspaceRuntimeLocaleOverrides[locale],
  ...workspaceTransferLocaleOverrides[locale],
  ...helpSettingsLocaleOverrides[locale],
  ...terminalPanelLocaleOverrides[locale],
  ...systemSettingsLocaleOverrides[locale],
  ...workspaceFilePanelStateLocaleOverrides[locale],
} as const;
