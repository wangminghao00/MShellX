"use client";

import { Suspense } from "react";
import { ConnectionsWorkbench } from "@components/connections/connections-workbench";
import { ConnectionContextMenu } from "@components/connections/connection-context-menu";
import { ConnectionEditorDialog } from "@components/connections/connection-editor-dialog";
import { FolderEditorDialog } from "@components/connections/folder-editor-dialog";
import { useConnectionsScreen } from "@hooks/connections/use-connections-screen";

type ConnectionsScreenProps = {
  active?: boolean;
  preloaded?: boolean;
};

function ConnectionsPageContent({
  active = true,
}: ConnectionsScreenProps) {
  const {
    labels,
    isEnglish,
    importInputRef,
    query,
    setQuery,
    foldersCount,
    connectionsCount,
    nodes,
    expandedSet,
    checkedSet,
    selectedId,
    selectedNode,
    selectedChildrenCount,
    selectedDescendantsCount,
    hasClipboard,
    contextMenu,
    contextNode,
    configDialogKey,
    configDialogOpen,
    editingConfigNode,
    folderDialogKey,
    folderDialogOpen,
    editingFolderName,
    editingFolder,
    onImport,
    onExport,
    onToggleExpand,
    onToggleChecked,
    onSelect,
    onEditNode,
    onDeleteNode,
    onContextMenu,
    onBlankContextMenu,
    onConnectNode,
    onAddFolder,
    onAddConfig,
    onDeleteSelected,
    onCopyConfig,
    onPasteConfig,
    onCloseContextMenu,
    onContextAction,
    onConfigDialogOpenChange,
    onConfigSubmit,
    onFolderDialogOpenChange,
    onFolderSubmit,
    onImportFile,
  } = useConnectionsScreen(active);

  return (
    <>
      <div onClick={onCloseContextMenu} className="h-full">
        <ConnectionsWorkbench
          labels={labels}
          isEnglish={isEnglish}
          foldersCount={foldersCount}
          connectionsCount={connectionsCount}
          query={query}
          setQuery={setQuery}
          onImport={onImport}
          onExport={onExport}
          nodes={nodes}
          expandedSet={expandedSet}
          checkedSet={checkedSet}
          selectedId={selectedId}
          onToggleExpand={onToggleExpand}
          onToggleChecked={onToggleChecked}
          onSelect={onSelect}
          onEditNode={onEditNode}
          onDeleteNode={onDeleteNode}
          onContextMenu={onContextMenu}
          onBlankContextMenu={onBlankContextMenu}
          onConnectNode={onConnectNode}
          onAddFolder={onAddFolder}
          onAddConfig={onAddConfig}
          onDeleteSelected={onDeleteSelected}
          checkedCount={checkedSet.size}
          selectedNode={selectedNode}
          selectedChildrenCount={selectedChildrenCount}
          selectedDescendantsCount={selectedDescendantsCount}
          hasClipboard={hasClipboard}
          onCopyConfig={onCopyConfig}
          onPasteConfig={onPasteConfig}
        />
      </div>

      <input
        ref={importInputRef}
        type="file"
        accept=".json,application/json,text/json"
        className="hidden"
        onChange={onImportFile}
      />

      <ConnectionEditorDialog
        key={configDialogKey}
        open={configDialogOpen}
        isEnglish={isEnglish}
        node={editingConfigNode}
        onOpenChange={onConfigDialogOpenChange}
        onSubmit={onConfigSubmit}
      />

      <FolderEditorDialog
        key={folderDialogKey}
        open={folderDialogOpen}
        isEnglish={isEnglish}
        initialName={editingFolderName}
        editing={editingFolder}
        onOpenChange={onFolderDialogOpenChange}
        onSubmit={onFolderSubmit}
      />

      <ConnectionContextMenu
        open={contextMenu.open}
        x={contextMenu.x}
        y={contextMenu.y}
        node={contextNode}
        hasClipboard={hasClipboard}
        isEnglish={isEnglish}
        onClose={onCloseContextMenu}
        onAction={onContextAction}
      />
    </>
  );
}

export default function ConnectionsPage({
  active = true,
  preloaded = false,
}: ConnectionsScreenProps) {
  if (preloaded && !active) {
    return (
      <div
        className="h-full min-h-0 bg-transparent"
        data-connections-screen="preloaded"
      />
    );
  }

  return (
    <Suspense fallback={null}>
      <ConnectionsPageContent active={active} preloaded={preloaded} />
    </Suspense>
  );
}
