import { zhTWNavMessages } from "../domains/nav/zh-TW";
import { zhTWHomeMessages } from "../domains/home/zh-TW";
import { zhTWQuickPanelMessages } from "../domains/quickPanel/zh-TW";
import { zhTWCommonMessages } from "../domains/common/zh-TW";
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
import { zhTWAiAssistantMessages } from "../domains/aiAssistant/zh-TW";
import { zhTWAiSettingsMessages } from "../domains/aiSettings/zh-TW";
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

const locale = "zh-TW" as const;

export const zhTWMessages = {
  ...zhTWNavMessages,
  ...zhTWHomeMessages,
  ...zhTWQuickPanelMessages,
  ...zhTWCommonMessages,
  ...zhTWConnectionDetailsMessages,
  ...zhTWConnectionEditorMessages,
  ...zhTWConnectionPageMessages,
  ...zhTWFolderEditorMessages,
  ...zhTWSettingsMessages,
  workspace: {
    ...zhTWWorkspaceMessages.workspace,
    ...workspaceLocaleOverrides[locale].workspace,
  },
  ...zhTWWorkspaceFilesMessages,
  workspaceScripts: {
    ...zhTWWorkspaceScriptsMessages.workspaceScripts,
    ...workspaceScriptsLocaleOverrides[locale].workspaceScripts,
  },
  workspaceForward: {
    ...zhTWWorkspaceForwardMessages.workspaceForward,
    ...workspaceForwardLocaleOverrides[locale].workspaceForward,
  },
  ...zhTWWorkspaceSessionToolsMessages,
  taskPage: {
    ...zhTWTaskPageMessages.taskPage,
    ...taskPageLocaleOverrides[locale].taskPage,
  },
  ...zhTWScriptsMessages,
  theme: {
    ...zhTWThemeMessages.theme,
    ...themeLocaleOverrides[locale].theme,
  },
  ...zhTWThemeSettingsMessages,
  titleBar: {
    ...zhTWTitleBarMessages.titleBar,
    ...titleBarLocaleOverrides[locale].titleBar,
  },
  ...zhTWTerminalSettingsMessages,
  ...zhTWAiAssistantMessages,
  ...zhTWAiSettingsMessages,
  ...zhTWUiMessages,
  ...zhTWFormMessages,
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
