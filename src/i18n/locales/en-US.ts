import { enUSNavMessages } from "../domains/nav/en-US";
import { enUSHomeMessages } from "../domains/home/en-US";
import { enUSQuickPanelMessages } from "../domains/quickPanel/en-US";
import { enUSCommonMessages } from "../domains/common/en-US";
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
import { enUSAiAssistantMessages } from "../domains/aiAssistant/en-US";
import { enUSAiSettingsMessages } from "../domains/aiSettings/en-US";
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

const locale = "en-US" as const;

export const enUSMessages = {
  ...enUSNavMessages,
  ...enUSHomeMessages,
  ...enUSQuickPanelMessages,
  ...enUSCommonMessages,
  ...enUSConnectionDetailsMessages,
  ...enUSConnectionEditorMessages,
  ...enUSConnectionPageMessages,
  ...enUSFolderEditorMessages,
  ...enUSSettingsMessages,
  workspace: {
    ...enUSWorkspaceMessages.workspace,
    ...workspaceLocaleOverrides[locale].workspace,
  },
  ...enUSWorkspaceFilesMessages,
  workspaceScripts: {
    ...enUSWorkspaceScriptsMessages.workspaceScripts,
    ...workspaceScriptsLocaleOverrides[locale].workspaceScripts,
  },
  workspaceForward: {
    ...enUSWorkspaceForwardMessages.workspaceForward,
    ...workspaceForwardLocaleOverrides[locale].workspaceForward,
  },
  ...enUSWorkspaceSessionToolsMessages,
  taskPage: {
    ...enUSTaskPageMessages.taskPage,
    ...taskPageLocaleOverrides[locale].taskPage,
  },
  ...enUSScriptsMessages,
  theme: {
    ...enUSThemeMessages.theme,
    ...themeLocaleOverrides[locale].theme,
  },
  ...enUSThemeSettingsMessages,
  titleBar: {
    ...enUSTitleBarMessages.titleBar,
    ...titleBarLocaleOverrides[locale].titleBar,
  },
  ...enUSTerminalSettingsMessages,
  ...enUSAiAssistantMessages,
  ...enUSAiSettingsMessages,
  ...enUSUiMessages,
  ...enUSFormMessages,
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
