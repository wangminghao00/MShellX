"use client";

import { forwardRef } from "react";
import * as TabsPrimitive from "@radix-ui/react-tabs";
import { cn } from "@utils/cn";

const Tabs = TabsPrimitive.Root;

const TabsList = forwardRef<
  React.ElementRef<typeof TabsPrimitive.List>,
  React.ComponentPropsWithoutRef<typeof TabsPrimitive.List>
>(({ className, ...props }, ref) => (
  <TabsPrimitive.List
    ref={ref}
    className={cn(
      "inline-flex h-10 items-center justify-center rounded-lg p-1",
      "bg-[var(--theme-bg-secondary)] border border-[var(--theme-border-primary)]",
      className,
    )}
    {...props}
  />
));
TabsList.displayName = TabsPrimitive.List.displayName;

const TabsTrigger = forwardRef<
  React.ElementRef<typeof TabsPrimitive.Trigger>,
  React.ComponentPropsWithoutRef<typeof TabsPrimitive.Trigger> & {
    disableAnimation?: boolean;
  }
>(({ className, disableAnimation = false, ...props }, ref) => (
  <TabsPrimitive.Trigger
    ref={ref}
    className={cn(
      "inline-flex items-center justify-center whitespace-nowrap rounded-md px-3 py-1.5 text-sm font-medium",
      "text-[var(--theme-text-secondary)]",
      "hover:text-[var(--theme-text-primary)] hover:bg-[var(--theme-bg-hover)]",
      "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--theme-accent-primary)]/20",
      "disabled:pointer-events-none disabled:opacity-50",
      "data-[state=active]:bg-[var(--theme-bg-primary)] data-[state=active]:text-[var(--theme-accent-primary)] data-[state=active]:shadow-sm",
      disableAnimation
        ? "transition-colors"
        : "transition-[color,background-color,transform] duration-150 motion-safe:hover:scale-[1.02] motion-safe:active:scale-[0.98]",
      className,
    )}
    {...props}
  />
));
TabsTrigger.displayName = TabsPrimitive.Trigger.displayName;

const TabsContent = forwardRef<
  React.ElementRef<typeof TabsPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof TabsPrimitive.Content> & {
    disableAnimation?: boolean;
  }
>(({ className, disableAnimation = false, ...props }, ref) => (
  <TabsPrimitive.Content
    ref={ref}
    className={cn(
      "mt-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--theme-accent-primary)]/20",
      disableAnimation
        ? ""
        : "transition-[opacity,transform] duration-150 data-[state=inactive]:opacity-0 data-[state=inactive]:translate-y-1 data-[state=active]:opacity-100 data-[state=active]:translate-y-0",
      className,
    )}
    {...props}
  />
));
TabsContent.displayName = TabsPrimitive.Content.displayName;

const TabsUnderline = Tabs;

const TabsUnderlineList = forwardRef<
  React.ElementRef<typeof TabsPrimitive.List>,
  React.ComponentPropsWithoutRef<typeof TabsPrimitive.List>
>(({ className, ...props }, ref) => (
  <TabsPrimitive.List
    ref={ref}
    className={cn(
      "inline-flex h-10 items-center justify-start gap-4 border-b border-[var(--theme-border-primary)]",
      className,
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
>(({ className, disableAnimation = false, ...props }, ref) => (
  <TabsPrimitive.Trigger
    ref={ref}
    className={cn(
      "relative inline-flex items-center justify-center whitespace-nowrap px-3 py-2 text-sm font-medium",
      "text-[var(--theme-text-secondary)]",
      "hover:text-[var(--theme-text-primary)]",
      "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--theme-accent-primary)]/20",
      "disabled:pointer-events-none disabled:opacity-50",
      "data-[state=active]:text-[var(--theme-accent-primary)]",
      "after:absolute after:bottom-0 after:left-0 after:right-0 after:h-0.5 after:bg-[var(--theme-accent-primary)] after:content-['']",
      "after:origin-center after:scale-x-0 data-[state=active]:after:scale-x-100",
      disableAnimation
        ? "transition-colors"
        : "transition-[color,transform] duration-150 motion-safe:hover:-translate-y-0.5 after:transition-transform after:duration-150",
      className,
    )}
    {...props}
  />
));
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
