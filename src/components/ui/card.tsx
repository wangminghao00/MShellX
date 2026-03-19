"use client";

import { forwardRef } from "react";
import { motion, type HTMLMotionProps } from "framer-motion";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@utils/cn";
import { useTransition } from "@hooks/app/use-animation-config";

/**
 * 卡片变体配置
 */
const cardVariants = cva(
  "rounded-lg border transition-all duration-200 relative overflow-hidden",
  {
    variants: {
      variant: {
        // 默认卡片 - 使用主题背景色
        default:
          "app-surface-card",
        // 轮廓卡片 - 透明背景，边框
        outline:
          "bg-transparent border-[var(--theme-border-primary)]",
        // 幽灵卡片 - 无边框
        ghost: "app-surface-dense border-transparent shadow-none",
        // 强调卡片 - 使用强调色
        accent:
          "border-[color:color-mix(in_srgb,var(--theme-accent-primary)_24%,transparent)] bg-[color:color-mix(in_srgb,var(--theme-accent-primary)_10%,var(--app-panel-bg)_90%)]",
        // 光泽卡片 - 带光泽效果（科技感）
        glow: "app-surface-card border-[color:color-mix(in_srgb,var(--theme-accent-primary)_30%,var(--app-panel-border,var(--theme-border-primary))_70%)] shadow-[0_0_20px_var(--theme-glow-color)]",
      },
      padding: {
        none: "p-0",
        sm: "p-3",
        md: "p-4",
        lg: "p-6",
        xl: "p-8",
      },
      hoverable: {
        true: "cursor-pointer",
        false: "",
      },
    },
    defaultVariants: {
      variant: "default",
      padding: "md",
      hoverable: false,
    },
  }
);

export interface CardProps
  extends Omit<React.HTMLAttributes<HTMLDivElement>, "color">,
    VariantProps<typeof cardVariants> {
  /** 是否禁用动画 */
  disableAnimation?: boolean;
  /** 是否显示悬停效果 */
  hoverable?: boolean;
}

/**
 * Card 组件
 *
 * 统一的卡片组件，支持：
 * - 多种变体（default, outline, ghost, accent, glow）
 * - 多种内边距（none, sm, md, lg, xl）
 * - 主题自动适配
 * - 悬停动画效果
 * - 光泽效果（科技感）
 *
 * @example
 * ```tsx
 * <Card variant="default" padding="md">
 *   <CardHeader>
 *     <CardTitle>标题</CardTitle>
 *   </CardHeader>
 *   <CardContent>
 *     内容
 *   </CardContent>
 * </Card>
 *
 * <Card variant="glow" hoverable>
 *   科技感卡片
 * </Card>
 * ```
 */
const Card = forwardRef<HTMLDivElement, CardProps>(
  (
    {
      className,
      variant,
      padding,
      hoverable = false,
      disableAnimation = false,
      children,
      ...props
    },
    ref
  ) => {
    const transition = useTransition();

    // 悬停动画变体
    const hoverVariants = {
      rest: {
        scale: 1,
        y: 0,
      },
      hover: {
        scale: 1.02,
        y: -4,
      },
      tap: {
        scale: 0.98,
      },
    };

    // 如果禁用动画，返回普通 div
    if (disableAnimation) {
      return (
        <div
          className={cn(
            cardVariants({ variant, padding, hoverable, className })
          )}
          ref={ref}
          {...props}
        >
          {children}
        </div>
      );
    }

    // 返回带动画的 motion.div
    return (
      <motion.div
        className={cn(
          cardVariants({ variant, padding, hoverable, className })
        )}
        ref={ref}
        initial="rest"
        whileHover={hoverable ? "hover" : undefined}
        whileTap={hoverable ? "tap" : undefined}
        variants={hoverable ? hoverVariants : undefined}
        transition={transition}
        {...(props as HTMLMotionProps<"div">)}
      >
        {children}
      </motion.div>
    );
  }
);

Card.displayName = "Card";

/**
 * CardHeader 组件
 */
const CardHeader = forwardRef<
  HTMLDivElement,
  React.HTMLAttributes<HTMLDivElement>
>(({ className, ...props }, ref) => (
  <div
    ref={ref}
    className={cn("flex flex-col space-y-1.5", className)}
    {...props}
  />
));
CardHeader.displayName = "CardHeader";

/**
 * CardTitle 组件
 */
const CardTitle = forwardRef<
  HTMLHeadingElement,
  React.HTMLAttributes<HTMLHeadingElement>
>(({ className, ...props }, ref) => (
  <h3
    ref={ref}
    className={cn(
      "text-lg font-semibold leading-none tracking-tight text-[var(--theme-text-primary)]",
      className
    )}
    {...props}
  />
));
CardTitle.displayName = "CardTitle";

/**
 * CardDescription 组件
 */
const CardDescription = forwardRef<
  HTMLParagraphElement,
  React.HTMLAttributes<HTMLParagraphElement>
>(({ className, ...props }, ref) => (
  <p
    ref={ref}
    className={cn(
      "text-sm text-[var(--theme-text-secondary)]",
      className
    )}
    {...props}
  />
));
CardDescription.displayName = "CardDescription";

/**
 * CardContent 组件
 */
const CardContent = forwardRef<
  HTMLDivElement,
  React.HTMLAttributes<HTMLDivElement>
>(({ className, ...props }, ref) => (
  <div ref={ref} className={cn("pt-0", className)} {...props} />
));
CardContent.displayName = "CardContent";

/**
 * CardFooter 组件
 */
const CardFooter = forwardRef<
  HTMLDivElement,
  React.HTMLAttributes<HTMLDivElement>
>(({ className, ...props }, ref) => (
  <div
    ref={ref}
    className={cn("flex items-center pt-4", className)}
    {...props}
  />
));
CardFooter.displayName = "CardFooter";

export {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
  CardFooter,
  cardVariants,
};
