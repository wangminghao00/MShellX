"use client";

import { forwardRef, type ReactNode } from "react";
import { motion, type HTMLMotionProps } from "framer-motion";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@utils/cn";
import { useTransition } from "@hooks/app/use-animation-config";

/**
 * 输入框变体配置
 */
const inputVariants = cva(
  "flex min-w-0 w-full rounded-xl border transition-all duration-200 file:border-0 file:bg-transparent file:text-sm file:font-medium placeholder:text-[var(--theme-text-tertiary)] focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50",
  {
    variants: {
      variant: {
        // 默认输入框
        default:
          "bg-[color:color-mix(in_srgb,var(--theme-bg-secondary)_88%,var(--theme-bg-primary)_12%)] border-[color:var(--theme-border-primary)] text-[var(--theme-text-primary)] shadow-[inset_0_1px_0_color-mix(in_srgb,white_22%,transparent)] focus-visible:border-[color:var(--theme-accent-primary)] focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-[color:var(--app-focus-ring-strong)] hover:border-[color:var(--theme-border-secondary)]",
        // 轮廓输入框
        outline:
          "bg-[color:color-mix(in_srgb,var(--theme-bg-primary)_70%,transparent)] border-[color:var(--theme-border-primary)] text-[var(--theme-text-primary)] shadow-[inset_0_1px_0_color-mix(in_srgb,white_18%,transparent)] focus-visible:border-[color:var(--theme-accent-primary)] focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-[color:var(--app-focus-ring-strong)] hover:border-[color:var(--theme-border-secondary)]",
        // 幽灵输入框（无边框）
        ghost:
          "bg-[color:color-mix(in_srgb,var(--theme-bg-secondary)_80%,transparent)] border-transparent text-[var(--theme-text-primary)] shadow-[inset_0_1px_0_color-mix(in_srgb,white_18%,transparent)] focus-visible:border-[color:var(--theme-accent-primary)] focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-[color:var(--app-focus-ring-strong)] focus-visible:bg-[color:var(--theme-bg-tertiary)]",
        // 错误状态
        error:
          "bg-[color:color-mix(in_srgb,var(--theme-bg-secondary)_88%,var(--theme-bg-primary)_12%)] border-[color:var(--theme-error)] text-[var(--theme-text-primary)] shadow-[inset_0_1px_0_color-mix(in_srgb,white_18%,transparent)] focus-visible:border-[color:var(--theme-error)] focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-[color:color-mix(in_srgb,var(--theme-error)_34%,transparent)]",
        // 成功状态
        success:
          "bg-[color:color-mix(in_srgb,var(--theme-bg-secondary)_88%,var(--theme-bg-primary)_12%)] border-[color:var(--theme-success)] text-[var(--theme-text-primary)] shadow-[inset_0_1px_0_color-mix(in_srgb,white_18%,transparent)] focus-visible:border-[color:var(--theme-success)] focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-[color:color-mix(in_srgb,var(--theme-success)_34%,transparent)]",
      },
      size: {
        sm: "h-8 px-3 py-1 text-sm",
        md: "h-10 px-4 py-2 text-sm",
        lg: "h-11 px-4 py-2 text-base",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "md",
    },
  }
);

export interface InputProps
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, "size">,
    VariantProps<typeof inputVariants> {
  /** 左侧图标 */
  leftIcon?: ReactNode;
  /** 右侧图标 */
  rightIcon?: ReactNode;
  /** 是否禁用动画 */
  disableAnimation?: boolean;
  /** 错误信息 */
  error?: string;
  /** 帮助文本 */
  helperText?: string;
}

/**
 * Input 组件
 *
 * 统一的输入框组件，支持：
 * - 多种变体（default, outline, ghost, error, success）
 * - 多种尺寸（sm, md, lg）
 * - 左右图标
 * - 错误提示
 * - 帮助文本
 * - 主题自动适配
 * - 聚焦动画
 *
 * @example
 * ```tsx
 * <Input
 *   variant="default"
 *   size="md"
 *   placeholder="请输入..."
 * />
 *
 * <Input
 *   variant="error"
 *   error="必填项"
 *   leftIcon={<IconUser />}
 * />
 *
 * <Input
 *   variant="success"
 *   helperText="格式正确"
 *   rightIcon={<IconCheck />}
 * />
 * ```
 */
const Input = forwardRef<HTMLInputElement, InputProps>(
  (
    {
      className,
      variant,
      size,
      type = "text",
      leftIcon,
      rightIcon,
      disableAnimation = false,
      error,
      helperText,
      ...props
    },
    ref
  ) => {
    const transition = useTransition();

    // 如果有错误，使用 error 变体
    const finalVariant = error ? "error" : variant;

    // 聚焦动画变体
    // 如果有图标，需要包装容器
    if (leftIcon || rightIcon) {
      return (
        <div className="relative min-w-0 w-full">
          {leftIcon && (
            <div className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--theme-text-tertiary)]">
              {leftIcon}
            </div>
          )}
          {disableAnimation ? (
            <input
              type={type}
              className={cn(
                inputVariants({ variant: finalVariant, size, className }),
                leftIcon ? "pl-10" : "",
                rightIcon ? "pr-10" : ""
              )}
              ref={ref}
              {...props}
            />
          ) : (
            <motion.input
              type={type}
              className={cn(
                inputVariants({ variant: finalVariant, size, className }),
                leftIcon ? "pl-10" : "",
                rightIcon ? "pr-10" : ""
              )}
              ref={ref}
              transition={transition}
              {...(props as HTMLMotionProps<"input">)}
            />
          )}
          {rightIcon && (
            <div className="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--theme-text-tertiary)]">
              {rightIcon}
            </div>
          )}
          {error && (
            <p className="mt-1 text-xs text-[var(--theme-error)]">{error}</p>
          )}
          {helperText && !error && (
            <p className="mt-1 text-xs text-[var(--theme-text-tertiary)]">
              {helperText}
            </p>
          )}
        </div>
      );
    }

    // 无图标的简单输入框
    return (
      <div className="min-w-0 w-full">
        {disableAnimation ? (
          <input
            type={type}
            className={cn(inputVariants({ variant: finalVariant, size, className }))}
            ref={ref}
            {...props}
          />
        ) : (
          <motion.input
            type={type}
            className={cn(inputVariants({ variant: finalVariant, size, className }))}
            ref={ref}
            transition={transition}
            {...(props as HTMLMotionProps<"input">)}
          />
        )}
        {error && (
          <p className="mt-1 text-xs text-[var(--theme-error)]">{error}</p>
        )}
        {helperText && !error && (
          <p className="mt-1 text-xs text-[var(--theme-text-tertiary)]">
            {helperText}
          </p>
        )}
      </div>
    );
  }
);

Input.displayName = "Input";

/**
 * Textarea 组件
 */
const textareaVariants = cva(
  "flex min-h-[80px] min-w-0 w-full rounded-xl border transition-all duration-200 placeholder:text-[var(--theme-text-tertiary)] focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50 resize-none",
  {
    variants: {
      variant: {
        default:
          "bg-[color:color-mix(in_srgb,var(--theme-bg-secondary)_88%,var(--theme-bg-primary)_12%)] border-[color:var(--theme-border-primary)] text-[var(--theme-text-primary)] shadow-[inset_0_1px_0_color-mix(in_srgb,white_22%,transparent)] focus-visible:border-[color:var(--theme-accent-primary)] focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-[color:var(--app-focus-ring-strong)] hover:border-[color:var(--theme-border-secondary)]",
        outline:
          "bg-[color:color-mix(in_srgb,var(--theme-bg-primary)_70%,transparent)] border-[color:var(--theme-border-primary)] text-[var(--theme-text-primary)] shadow-[inset_0_1px_0_color-mix(in_srgb,white_18%,transparent)] focus-visible:border-[color:var(--theme-accent-primary)] focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-[color:var(--app-focus-ring-strong)] hover:border-[color:var(--theme-border-secondary)]",
        ghost:
          "bg-[color:color-mix(in_srgb,var(--theme-bg-secondary)_80%,transparent)] border-transparent text-[var(--theme-text-primary)] shadow-[inset_0_1px_0_color-mix(in_srgb,white_18%,transparent)] focus-visible:border-[color:var(--theme-accent-primary)] focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-[color:var(--app-focus-ring-strong)] focus-visible:bg-[color:var(--theme-bg-tertiary)]",
        error:
          "bg-[color:color-mix(in_srgb,var(--theme-bg-secondary)_88%,var(--theme-bg-primary)_12%)] border-[color:var(--theme-error)] text-[var(--theme-text-primary)] shadow-[inset_0_1px_0_color-mix(in_srgb,white_18%,transparent)] focus-visible:border-[color:var(--theme-error)] focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-[color:color-mix(in_srgb,var(--theme-error)_34%,transparent)]",
        success:
          "bg-[color:color-mix(in_srgb,var(--theme-bg-secondary)_88%,var(--theme-bg-primary)_12%)] border-[color:var(--theme-success)] text-[var(--theme-text-primary)] shadow-[inset_0_1px_0_color-mix(in_srgb,white_18%,transparent)] focus-visible:border-[color:var(--theme-success)] focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-[color:color-mix(in_srgb,var(--theme-success)_34%,transparent)]",
      },
      size: {
        sm: "px-3 py-2 text-sm",
        md: "px-4 py-2 text-sm",
        lg: "px-4 py-3 text-base",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "md",
    },
  }
);

export interface TextareaProps
  extends React.TextareaHTMLAttributes<HTMLTextAreaElement>,
    VariantProps<typeof textareaVariants> {
  /** 是否禁用动画 */
  disableAnimation?: boolean;
  /** 错误信息 */
  error?: string;
  /** 帮助文本 */
  helperText?: string;
}

const Textarea = forwardRef<HTMLTextAreaElement, TextareaProps>(
  (
    {
      className,
      variant,
      size,
      disableAnimation = false,
      error,
      helperText,
      ...props
    },
    ref
  ) => {
    const transition = useTransition();
    const finalVariant = error ? "error" : variant;

    return (
      <div className="min-w-0 w-full">
        {disableAnimation ? (
          <textarea
            className={cn(textareaVariants({ variant: finalVariant, size, className }))}
            ref={ref}
            {...props}
          />
        ) : (
          <motion.textarea
            className={cn(textareaVariants({ variant: finalVariant, size, className }))}
            ref={ref}
            transition={transition}
            {...(props as HTMLMotionProps<"textarea">)}
          />
        )}
        {error && (
          <p className="mt-1 text-xs text-[var(--theme-error)]">{error}</p>
        )}
        {helperText && !error && (
          <p className="mt-1 text-xs text-[var(--theme-text-tertiary)]">
            {helperText}
          </p>
        )}
      </div>
    );
  }
);

Textarea.displayName = "Textarea";

export { Input, Textarea, inputVariants, textareaVariants };

