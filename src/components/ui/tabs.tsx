"use client";

import { forwardRef } from "react";
import * as TabsPrimitive from "@radix-ui/react-tabs";
import { motion, type HTMLMotionProps } from "framer-motion";
import { cn } from "@utils/cn";
import { useTransition } from "@hooks/app/use-animation-config";

/**
 * Tabs Root 组件
 */
const Tabs = TabsPrimitive.Root;

/**
 * Tabs List 组件（标签列表容器）
 */
const TabsList = forwardRef<
  React.ElementRef<typeof TabsPrimitive.List>,
  React.ComponentPropsWithoutRef<typeof TabsPrimitive.List>
>(({ className, ...props }, ref) => (
  <TabsPrimitive.List
    ref={ref}
    className={cn(
      "inline-flex h-10 items-center justify-center rounded-lg p-1",
      "bg-[var(--theme-bg-secondary)] border border-[var(--theme-border-primary)]",
      className
    )}
    {...props}
  />
));
TabsList.displayName = TabsPrimitive.List.displayName;

/**
 * Tabs Trigger 组件（标签按钮）
 */
const TabsTrigger = forwardRef<
  React.ElementRef<typeof TabsPrimitive.Trigger>,
  React.ComponentPropsWithoutRef<typeof TabsPrimitive.Trigger> & {
    disableAnimation?: boolean;
  }
>(({ className, disableAnimation = false, ...props }, ref) => {
  const transition = useTransition();
  const motionProps: Partial<HTMLMotionProps<"button">> = disableAnimation
    ? {}
    : {
        whileHover: { scale: 1.02 },
        whileTap: { scale: 0.98 },
        transition,
      };

  return (
    <TabsPrimitive.Trigger
      ref={ref}
      asChild
      {...props}
    >
      {disableAnimation ? (
        <button
          className={cn(
            "inline-flex items-center justify-center whitespace-nowrap rounded-md px-3 py-1.5 text-sm font-medium",
            "text-[var(--theme-text-secondary)]",
            "hover:text-[var(--theme-text-primary)] hover:bg-[var(--theme-bg-hover)]",
            "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--theme-accent-primary)]/20",
            "disabled:pointer-events-none disabled:opacity-50",
            "data-[state=active]:bg-[var(--theme-bg-primary)] data-[state=active]:text-[var(--theme-accent-primary)] data-[state=active]:shadow-sm",
            "transition-all duration-200",
            "relative",
            className
          )}
        >
          {props.children}
        </button>
      ) : (
        <motion.button
          className={cn(
            "inline-flex items-center justify-center whitespace-nowrap rounded-md px-3 py-1.5 text-sm font-medium",
            "text-[var(--theme-text-secondary)]",
            "hover:text-[var(--theme-text-primary)] hover:bg-[var(--theme-bg-hover)]",
            "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--theme-accent-primary)]/20",
            "disabled:pointer-events-none disabled:opacity-50",
            "data-[state=active]:bg-[var(--theme-bg-primary)] data-[state=active]:text-[var(--theme-accent-primary)] data-[state=active]:shadow-sm",
            "transition-all duration-200",
            "relative",
            className
          )}
          {...motionProps}
        >
          {props.children}
        </motion.button>
      )}
    </TabsPrimitive.Trigger>
  );
});
TabsTrigger.displayName = TabsPrimitive.Trigger.displayName;

/**
 * Tabs Content 组件（标签内容）
 */
const TabsContent = forwardRef<
  React.ElementRef<typeof TabsPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof TabsPrimitive.Content> & {
    disableAnimation?: boolean;
  }
>(({ className, disableAnimation = false, ...props }, ref) => {
  const transition = useTransition();

  return (
    <TabsPrimitive.Content
      ref={ref}
      asChild
      {...props}
    >
      <motion.div
        className={cn(
          "mt-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--theme-accent-primary)]/20",
          className
        )}
        initial={disableAnimation ? undefined : { opacity: 0, y: 10 }}
        animate={disableAnimation ? undefined : { opacity: 1, y: 0 }}
        exit={disableAnimation ? undefined : { opacity: 0, y: -10 }}
        transition={transition}
      >
        {props.children}
      </motion.div>
    </TabsPrimitive.Content>
  );
});
TabsContent.displayName = TabsPrimitive.Content.displayName;

/**
 * Tabs 下划线变体（带动画下划线）
 *
 * 使用示例：
 * ```tsx
 * <TabsUnderline defaultValue="tab1">
 *   <TabsUnderlineList>
 *     <TabsUnderlineTrigger value="tab1">标签1</TabsUnderlineTrigger>
 *     <TabsUnderlineTrigger value="tab2">标签2</TabsUnderlineTrigger>
 *   </TabsUnderlineList>
 *   <TabsContent value="tab1">内容1</TabsContent>
 *   <TabsContent value="tab2">内容2</TabsContent>
 * </TabsUnderline>
 * ```
 */
const TabsUnderline = Tabs;

const TabsUnderlineList = forwardRef<
  React.ElementRef<typeof TabsPrimitive.List>,
  React.ComponentPropsWithoutRef<typeof TabsPrimitive.List>
>(({ className, ...props }, ref) => (
  <TabsPrimitive.List
    ref={ref}
    className={cn(
      "inline-flex h-10 items-center justify-start gap-4 border-b border-[var(--theme-border-primary)]",
      className
    )}
    {...props}
  />
));
TabsUnderlineList.displayName = "TabsUnderlineList";

const TabsUnderlineTrigger = forwardRef<
  React.ElementRef<typeof TabsPrimitive.Trigger>,
  React.ComponentPropsWithoutRef<typeof TabsPrimitive.Trigger> & {
    disableAnimation?: boolean;
  }
>(({ className, disableAnimation = false, ...props }, ref) => {
  const transition = useTransition();
  const isActive = (props as { "data-state"?: string })["data-state"] === "active";

  return (
    <TabsPrimitive.Trigger
      ref={ref}
      asChild
      {...props}
    >
      <motion.button
        className={cn(
          "relative inline-flex items-center justify-center whitespace-nowrap px-3 py-2 text-sm font-medium",
          "text-[var(--theme-text-secondary)]",
          "hover:text-[var(--theme-text-primary)]",
          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--theme-accent-primary)]/20",
          "disabled:pointer-events-none disabled:opacity-50",
          "data-[state=active]:text-[var(--theme-accent-primary)]",
          "transition-colors duration-200",
          className
        )}
        whileHover={disableAnimation ? undefined : { y: -2 }}
        transition={transition}
      >
        {props.children}
        {/* 激活状态下划线 */}
        <motion.span
          className="absolute bottom-0 left-0 right-0 h-0.5 bg-[var(--theme-accent-primary)]"
          initial={false}
          animate={{
            scaleX: isActive ? 1 : 0,
          }}
          transition={transition}
        />
      </motion.button>
    </TabsPrimitive.Trigger>
  );
});
TabsUnderlineTrigger.displayName = "TabsUnderlineTrigger";

export {
  Tabs,
  TabsList,
  TabsTrigger,
  TabsContent,
  TabsUnderline,
  TabsUnderlineList,
  TabsUnderlineTrigger,
};
