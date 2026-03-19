"use client";

import { useMemo, useState } from "react";
import { FolderPlus, PencilLine } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@components/ui/dialog";
import { Button } from "@components/ui/button";
import { Input } from "@components/ui/input";

interface FolderEditorDialogProps {
  open: boolean;
  isEnglish: boolean;
  initialName: string;
  editing: boolean;
  onOpenChange: (open: boolean) => void;
  onSubmit: (name: string) => void;
}

export function FolderEditorDialog({
  open,
  isEnglish,
  initialName,
  editing,
  onOpenChange,
  onSubmit,
}: FolderEditorDialogProps) {
  const [name, setName] = useState(initialName);

  const labels = useMemo(
    () => ({
      titleCreate: isEnglish ? "Add Node" : "添加节点",
      titleEdit: isEnglish ? "Rename Node" : "重命名节点",
      name: isEnglish ? "Node Name" : "节点名称",
      placeholder: isEnglish ? "e.g. Production Cluster" : "例如：生产集群",
      required: isEnglish ? "Node name is required." : "节点名称不能为空。",
      cancel: isEnglish ? "Cancel" : "取消",
      save: isEnglish ? "Save" : "保存",
    }),
    [isEnglish]
  );

  const submit = () => {
    const trimmed = name.trim();
    if (!trimmed) {
      toast.error(labels.required);
      return;
    }
    onSubmit(trimmed);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        showClose={false}
        className="!w-[min(42rem,88vw)] sm:!w-[42rem] max-w-none border border-[var(--theme-border)] bg-[var(--theme-bg-primary)] p-0 text-[var(--theme-text-primary)]"
      >
        <DialogDescription className="sr-only">
          {isEnglish
            ? "Create or rename a connection folder node."
            : "创建或重命名连接分组节点。"}
        </DialogDescription>
        <div className="flex items-center justify-between border-b border-[var(--theme-border)] px-6 py-4">
          <DialogTitle className="flex items-center gap-2 text-base font-semibold">
            {editing ? <PencilLine className="h-4 w-4 text-[var(--theme-accent-primary)]" /> : <FolderPlus className="h-4 w-4 text-[var(--theme-accent-primary)]" />}
            {editing ? labels.titleEdit : labels.titleCreate}
          </DialogTitle>
        </div>

        <div className="px-6 py-5">
          <label className="block w-full space-y-2">
            <span className="text-xs text-[var(--theme-text-secondary)]">{labels.name}</span>
            <Input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={labels.placeholder}
              autoFocus
            />
          </label>
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-[var(--theme-border)] px-6 py-4">
          <Button
            size="sm"
            variant="outline"
            onClick={() => onOpenChange(false)}
          >
            {labels.cancel}
          </Button>
          <Button
            size="sm"
            onClick={submit}
          >
            {labels.save}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
