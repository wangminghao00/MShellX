"use client";

import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@components/ui/dialog";
import { Button } from "@components/ui/button";
import { useI18n } from "@hooks/app/use-i18n";

type HomeStarDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirmStar: () => void;
  onLater: () => void;
};

const STAR_URL = "https://github.com/wangminghao00/MShellX/stargazers";

export function HomeStarDialog({
  open,
  onOpenChange,
  onConfirmStar,
  onLater,
}: HomeStarDialogProps) {
  const { t } = useI18n();

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        showClose={false}
        className="w-[min(92vw,30rem)] rounded-[24px] p-0"
      >
        <div className="border-b border-[color:var(--theme-border-primary)] px-5 py-4">
          <DialogHeader>
            <DialogTitle className="text-base font-semibold">
              {t("homeScreen.starDialogTitle")}
            </DialogTitle>
            <DialogDescription className="mt-2 leading-6">
              {t("homeScreen.starDialogDesc")}
            </DialogDescription>
          </DialogHeader>
        </div>

        <div className="space-y-3 px-5 py-4">
          <div className="rounded-2xl border border-[color:color-mix(in_srgb,var(--theme-accent-primary)_24%,transparent)] bg-[color:color-mix(in_srgb,var(--theme-accent-primary)_8%,transparent)] px-4 py-3 text-sm leading-6 text-[color:var(--theme-text-primary)]">
            <div className="font-medium">{t("homeScreen.starDialogLinkLabel")}</div>
            <div className="mt-1 break-all text-[color:var(--theme-text-secondary)]">{STAR_URL}</div>
          </div>
        </div>

        <DialogFooter className="border-t border-[color:var(--theme-border-primary)] px-5 py-4 sm:justify-end sm:space-x-0 sm:gap-2">
          <Button
            type="button"
            variant="secondary"
            onClick={onLater}
          >
            {t("homeScreen.starDialogLater")}
          </Button>
          <Button
            type="button"
            onClick={onConfirmStar}
          >
            {t("homeScreen.starDialogConfirm")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
