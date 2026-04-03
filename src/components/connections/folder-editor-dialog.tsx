"use client";

import { useMemo, useState } from "react";
import { FolderPlus, PencilLine } from "lucide-react";
import { toast } from "sonner";
import { useI18n } from "@hooks/app/use-i18n";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@components/ui/dialog";
import { Button } from "@components/ui/button";
import { Input } from "@components/ui/input";

interface FolderEditorDialogProps {
  open: boolean;
  initialName: string;
  editing: boolean;
  onOpenChange: (open: boolean) => void;
  onSubmit: (name: string) => void;
}

export function FolderEditorDialog({
  open,
  initialName,
  editing,
  onOpenChange,
  onSubmit,
}: FolderEditorDialogProps) {
  const [name, setName] = useState(() => initialName);
  const { t } = useI18n();

  const labels = useMemo(
    () => ({
      titleCreate: t("folderEditor.titleCreate"),
      titleEdit: t("folderEditor.titleEdit"),
      name: t("folderEditor.name"),
      placeholder: t("folderEditor.placeholder"),
      required: t("folderEditor.required"),
      description: t("folderEditor.description"),
      cancel: t("folderEditor.cancel"),
      save: t("folderEditor.save"),
    }),
    [t]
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
        className="app-surface-overlay !w-[min(42rem,88vw)] max-w-none rounded-[24px] border border-[color:var(--theme-border-primary)] p-0 text-[color:var(--theme-text-primary)] sm:!w-[42rem]"
      >
        <DialogDescription className="sr-only">{labels.description}</DialogDescription>
        <div className="app-surface-dense flex items-center justify-between rounded-t-[inherit] px-6 py-4">
          <DialogTitle className="flex items-center gap-2 text-base font-semibold">
            {editing ? <PencilLine className="h-4 w-4 text-[color:var(--theme-accent-primary)]" /> : <FolderPlus className="h-4 w-4 text-[color:var(--theme-accent-primary)]" />}
            {editing ? labels.titleEdit : labels.titleCreate}
          </DialogTitle>
        </div>

        <div className="px-6 py-5">
          <label className="block w-full space-y-2">
            <span className="text-xs text-[color:var(--theme-text-secondary)]">{labels.name}</span>
            <Input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={labels.placeholder}
              autoFocus
            />
          </label>
        </div>

        <div className="app-surface-dense flex items-center justify-end gap-2 rounded-b-[inherit] px-6 py-4">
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
