"use client";

import { type ChangeEvent } from "react";
import { Check, Upload } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@utils/cn";
import { motion } from "framer-motion";
import type { AppConfig } from "@models/config";

export type ShellBackgroundOption = {
  value: Exclude<AppConfig["shellBackgroundPreset"], "custom">;
  label: string;
  desc: string;
  preview: string;
};

type ShellBackgroundPickerProps = {
  isEnglish: boolean;
  options: ShellBackgroundOption[];
  preset: AppConfig["shellBackgroundPreset"];
  image: string | null;
  onPresetChange: (value: AppConfig["shellBackgroundPreset"]) => void;
  onImageChange: (value: string | null) => void;
};

export function ShellBackgroundPicker({
  isEnglish,
  options,
  preset,
  image,
  onPresetChange,
  onImageChange,
}: ShellBackgroundPickerProps) {
  const handleImport = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    if (!file.type.startsWith("image/")) {
      toast.error(isEnglish ? "Please choose an image file" : "请选择图片文件");
      return;
    }
    if (file.size > 3 * 1024 * 1024) {
      toast.error(isEnglish ? "Image must be 3MB or smaller" : "图片大小需小于 3MB");
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === "string" ? reader.result : "";
      if (!result.startsWith("data:image/")) {
        toast.error(isEnglish ? "Failed to import image" : "导入图片失败");
        return;
      }
      onImageChange(result);
      onPresetChange("custom");
      toast.success(isEnglish ? "Background image imported" : "背景图片已导入");
    };
    reader.onerror = () => toast.error(isEnglish ? "Failed to read image file" : "读取图片失败");
    reader.readAsDataURL(file);
  };

  return (
    <div className="space-y-2">
      {/* Preset Options */}
      <div className="grid grid-cols-3 gap-2">
        {options.map((option) => {
          const isSelected = preset === option.value;
          return (
            <button
              key={option.value}
              type="button"
              onClick={() => onPresetChange(option.value)}
              className={cn(
                "relative overflow-hidden rounded-lg border transition-all",
                isSelected
                  ? "border-[color:var(--theme-accent-primary)] ring-2 ring-[color:var(--theme-accent-primary)] ring-offset-1 ring-offset-[color:var(--theme-bg-primary)]"
                  : "border-[color:var(--theme-border)] hover:border-[color:var(--theme-accent-primary)]"
              )}
            >
              <div
                className="h-16 w-full"
                style={{ backgroundImage: option.preview }}
              />
              <div className="bg-[color:var(--theme-bg-secondary)] p-2">
                <p className="text-xs font-medium text-[color:var(--theme-text-primary)]">
                  {option.label}
                </p>
              </div>
              {isSelected && (
                <motion.div
                  initial={{ scale: 0 }}
                  animate={{ scale: 1 }}
                  className="absolute right-1 top-1 flex h-5 w-5 items-center justify-center rounded-full bg-[color:var(--theme-accent-primary)] shadow-md"
                >
                  <Check className="h-3 w-3 text-[color:var(--theme-bg-primary)]" strokeWidth={3} />
                </motion.div>
              )}
            </button>
          );
        })}
      </div>

      {/* Custom Image Upload */}
      <div className="space-y-2">
        <label className="flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-[color:var(--theme-border)] bg-[color:var(--theme-bg-secondary)] px-3 py-2.5 text-sm transition-all hover:border-[color:var(--theme-accent-primary)] hover:bg-[color:var(--theme-bg-tertiary)]">
          <Upload className="h-4 w-4 text-[color:var(--theme-text-secondary)]" />
          <span className="text-[color:var(--theme-text-primary)]">
            {isEnglish ? "Upload Custom" : "上传自定义"}
          </span>
          <input
            type="file"
            accept="image/png,image/jpeg,image/webp,image/avif"
            onChange={handleImport}
            className="hidden"
          />
        </label>

        {image && (
          <button
            type="button"
            onClick={() => onPresetChange("custom")}
            className={cn(
              "relative w-full overflow-hidden rounded-lg border transition-all",
              preset === "custom"
                ? "border-[color:var(--theme-accent-primary)] ring-2 ring-[color:var(--theme-accent-primary)] ring-offset-1 ring-offset-[color:var(--theme-bg-primary)]"
                : "border-[color:var(--theme-border)] hover:border-[color:var(--theme-accent-primary)]"
            )}
          >
            <div
              className="h-16 w-full bg-cover bg-center"
              style={{ backgroundImage: `url(${image})` }}
            />
            <div className="flex items-center justify-between bg-[color:var(--theme-bg-secondary)] p-2">
              <p className="text-xs font-medium text-[color:var(--theme-text-primary)]">
                {isEnglish ? "Custom Image" : "自定义图片"}
              </p>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onImageChange(null);
                  if (preset === "custom") onPresetChange(options[0]!.value);
                }}
                className="text-xs text-[color:var(--theme-text-secondary)] hover:text-[color:var(--theme-text-primary)]"
              >
                {isEnglish ? "Remove" : "移除"}
              </button>
            </div>
            {preset === "custom" && (
              <motion.div
                initial={{ scale: 0 }}
                animate={{ scale: 1 }}
                className="absolute right-1 top-1 flex h-5 w-5 items-center justify-center rounded-full bg-[color:var(--theme-accent-primary)] shadow-md"
              >
                <Check className="h-3 w-3 text-[color:var(--theme-bg-primary)]" strokeWidth={3} />
              </motion.div>
            )}
          </button>
        )}
      </div>
    </div>
  );
}
