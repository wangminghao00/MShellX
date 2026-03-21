"use client";

import { forwardRef } from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import { motion, type HTMLMotionProps } from "framer-motion";
import { cn } from "@utils/cn";
import { useTransition } from "@hooks/app/use-animation-config";

/**
 * 按钮变体配置
 * 使用主题 CSS 变量实现统一的主题适配
 */
const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 rounded-xl font-medium transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--app-focus-ring-strong)] focus-visible:ring-offset-2 focus-visible:ring-offset-[color:var(--app-focus-offset)] disabled:pointer-events-none disabled:opacity-50 relative overflow-hidden border border-transparent",
  {
    variants: {
      variant: {
        // 主要按钮 - 使用主题强调色
        default:
          "bg-[linear-gradient(135deg,var(--theme-accent-primary),color-mix(in_srgb,var(--theme-accent-secondary)_18%,var(--theme-accent-primary)_82%))] text-[var(--theme-bg-primary)] shadow-[0_10px_24px_color-mix(in_srgb,var(--theme-accent-primary)_22%,transparent)] hover:brightness-[1.02] active:brightness-[0.96]",
        // 次要按钮 - 使用主题次要背景色
        secondary:
          "bg-[color:var(--app-control-bg)] text-[var(--theme-text-primary)] border-[color:var(--app-control-border)] shadow-[inset_0_1px_0_color-mix(in_srgb,white_24%,transparent)] hover:bg-[color:var(--app-control-hover)] active:bg-[color:var(--theme-bg-active)]",
        // 轮廓按钮 - 透明背景，边框
        outline:
          "border-[color:color-mix(in_srgb,var(--theme-accent-primary)_42%,var(--theme-border-primary)_58%)] bg-[color:color-mix(in_srgb,var(--theme-bg-primary)_56%,transparent)] text-[var(--theme-accent-primary)] hover:bg-[color:color-mix(in_srgb,var(--theme-accent-primary)_10%,var(--theme-bg-primary)_90%)] active:bg-[color:color-mix(in_srgb,var(--theme-accent-primary)_16%,var(--theme-bg-primary)_84%)]",
        // 幽灵按钮 - 无边框，悬停显示背景
        ghost:
          "bg-transparent text-[var(--theme-text-primary)] hover:bg-[color:var(--app-control-hover)] active:bg-[color:var(--theme-bg-active)]",
        // 危险按钮 - 使用错误色
        destructive:
          "bg-[linear-gradient(135deg,var(--theme-error),color-mix(in_srgb,var(--theme-error)_84%,black_16%))] text-[var(--theme-bg-primary)] shadow-[0_10px_22px_color-mix(in_srgb,var(--theme-error)_20%,transparent)] hover:brightness-[1.02] active:brightness-[0.96]",
        // 成功按钮 - 使用成功色
        success:
          "bg-[linear-gradient(135deg,var(--theme-success),color-mix(in_srgb,var(--theme-success)_82%,black_18%))] text-[var(--theme-bg-primary)] shadow-[0_10px_22px_color-mix(in_srgb,var(--theme-success)_18%,transparent)] hover:brightness-[1.02] active:brightness-[0.96]",
        // 链接按钮 - 文本样式
        link: "text-[var(--theme-accent-primary)] underline-offset-4 hover:underline",
      },
      size: {
        sm: "h-8 px-3 text-sm",
        md: "h-10 px-4 text-sm",
        lg: "h-11 px-6 text-base",
        xl: "h-12 px-8 text-lg",
        icon: "h-10 w-10",
        "icon-sm": "h-8 w-8 rounded-lg",
        "icon-lg": "h-12 w-12",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "md",
    },
  }
);

export interface ButtonProps
  extends Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "color">,
    VariantProps<typeof buttonVariants> {
  /** 是否作为子组件（使用 Radix Slot） */
  asChild?: boolean;
  /** 是否显示加载状态 */
  loading?: boolean;
  /** 是否禁用动画 */
  disableAnimation?: boolean;
}

/**
 * Button 组件
 *
 * 统一的按钮组件，支持：
 * - 多种变体（default, secondary, outline, ghost, destructive, success, link）
 * - 多种尺寸（sm, md, lg, xl, icon）
 * - 主题自动适配
 * - Framer Motion 动画
 * - 加载状态
 *
 * @example
 * ```tsx
 * <Button variant="default" size="md">
 *   点击我
 * </Button>
 *
 * <Button variant="outline" loading>
 *   加载中...
 * </Button>
 *
 * <Button variant="ghost" size="icon">
 *   <IconSearch />
 * </Button>
 * ```
 */
const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  (
    {
      className,
      variant,
      size,
      asChild = false,
      loading = false,
      disableAnimation = false,
      disabled,
      children,
      ...props
    },
    ref
  ) => {
    const transition = useTransition();

    // 如果使用 asChild，返回 Slot 组件（不带动画）
    if (asChild) {
      return (
        <Slot
          className={cn(buttonVariants({ variant, size, className }))}
          ref={ref}
          {...props}
        >
          {children}
        </Slot>
      );
    }

    // 动画变体
    const animationVariants = {
      rest: { scale: 1 },
      hover: { scale: 1.02 },
      tap: { scale: 0.98 },
    };

    // 如果禁用动画，返回普通 button
    if (disableAnimation) {
      return (
        <button
          className={cn(buttonVariants({ variant, size, className }))}
          ref={ref}
          disabled={disabled || loading}
          {...props}
        >
          {loading && (
            <svg
              className="animate-spin h-4 w-4"
              xmlns="http://www.w3.org/2000/svg"
              fill="none"
              viewBox="0 0 24 24"
            >
              <circle
                className="opacity-25"
                cx="12"
                cy="12"
                r="10"
                stroke="currentColor"
                strokeWidth="4"
              />
              <path
                className="opacity-75"
                fill="currentColor"
                d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
              />
            </svg>
          )}
          {children}
        </button>
      );
    }

    // 返回带动画的 motion.button
    return (
      <motion.button
        className={cn(buttonVariants({ variant, size, className }))}
        ref={ref}
        disabled={disabled || loading}
        initial="rest"
        whileHover="hover"
        whileTap="tap"
        variants={animationVariants}
        transition={transition}
        {...(props as HTMLMotionProps<"button">)}
      >
        {loading && (
          <motion.svg
            className="h-4 w-4"
            xmlns="http://www.w3.org/2000/svg"
            fill="none"
            viewBox="0 0 24 24"
            animate={{ rotate: 360 }}
            transition={{
              duration: 1,
              repeat: Infinity,
              ease: "linear",
            }}
          >
            <circle
              className="opacity-25"
              cx="12"
              cy="12"
              r="10"
              stroke="currentColor"
              strokeWidth="4"
            />
            <path
              className="opacity-75"
              fill="currentColor"
              d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
            />
          </motion.svg>
        )}
        {children}
      </motion.button>
    );
  }
);

Button.displayName = "Button";

export { Button, buttonVariants };

