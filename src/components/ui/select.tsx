"use client";

import { forwardRef } from "react";
import * as SelectPrimitive from "@radix-ui/react-select";
import { motion, type HTMLMotionProps } from "framer-motion";
import { Check, ChevronDown, ChevronUp } from "lucide-react";
import { cn } from "@utils/cn";
import { useTransition } from "@hooks/app/use-animation-config";

/**
 * Select Root 组件
 */
const Select = SelectPrimitive.Root;

/**
 * Select Group 组件
 */
const SelectGroup = SelectPrimitive.Group;

/**
 * Select Value 组件
 */
const SelectValue = SelectPrimitive.Value;

/**
 * Select Trigger 组件（选择器触发按钮）
 */
const SelectTrigger = forwardRef<
  React.ElementRef<typeof SelectPrimitive.Trigger>,
  React.ComponentPropsWithoutRef<typeof SelectPrimitive.Trigger> & {
    disableAnimation?: boolean;
  }
>(({ className, children, disableAnimation = false, ...props }, ref) => {
  const transition = useTransition();
  const motionProps: Partial<HTMLMotionProps<"button">> = disableAnimation
    ? {}
    : { transition };

  return (
    <SelectPrimitive.Trigger
      ref={ref}
      asChild
      {...props}
    >
      {disableAnimation ? (
        <button
          className={cn(
            "flex h-10 min-w-0 w-full items-center justify-between rounded-lg border px-4 py-2 text-sm",
            "bg-[var(--theme-bg-secondary)] border-[var(--theme-border-primary)] text-[var(--theme-text-primary)]",
            "placeholder:text-[var(--theme-text-tertiary)]",
            "hover:bg-[var(--theme-bg-hover)]",
            "focus:outline-none focus:ring-1 focus:ring-inset focus:ring-[color:var(--app-focus-ring-strong)] focus:border-[var(--theme-accent-primary)]",
            "disabled:cursor-not-allowed disabled:opacity-50",
            "transition-colors duration-200",
            className
          )}
        >
          {children}
          <SelectPrimitive.Icon asChild>
            <ChevronDown className="h-4 w-4 opacity-50" />
          </SelectPrimitive.Icon>
        </button>
      ) : (
        <motion.button
          className={cn(
            "flex h-10 min-w-0 w-full items-center justify-between rounded-lg border px-4 py-2 text-sm",
            "bg-[var(--theme-bg-secondary)] border-[var(--theme-border-primary)] text-[var(--theme-text-primary)]",
            "placeholder:text-[var(--theme-text-tertiary)]",
            "hover:bg-[var(--theme-bg-hover)]",
            "focus:outline-none focus:ring-1 focus:ring-inset focus:ring-[color:var(--app-focus-ring-strong)] focus:border-[var(--theme-accent-primary)]",
            "disabled:cursor-not-allowed disabled:opacity-50",
            "transition-colors duration-200",
            className
          )}
          {...motionProps}
        >
          {children}
          <SelectPrimitive.Icon asChild>
            <ChevronDown className="h-4 w-4 opacity-50" />
          </SelectPrimitive.Icon>
        </motion.button>
      )}
    </SelectPrimitive.Trigger>
  );
});
SelectTrigger.displayName = SelectPrimitive.Trigger.displayName;

/**
 * Select Scroll Up Button 组件
 */
const SelectScrollUpButton = forwardRef<
  React.ElementRef<typeof SelectPrimitive.ScrollUpButton>,
  React.ComponentPropsWithoutRef<typeof SelectPrimitive.ScrollUpButton>
>(({ className, ...props }, ref) => (
  <SelectPrimitive.ScrollUpButton
    ref={ref}
    className={cn(
      "flex cursor-default items-center justify-center py-1",
      className
    )}
    {...props}
  >
    <ChevronUp className="h-4 w-4" />
  </SelectPrimitive.ScrollUpButton>
));
SelectScrollUpButton.displayName = SelectPrimitive.ScrollUpButton.displayName;

/**
 * Select Scroll Down Button 组件
 */
const SelectScrollDownButton = forwardRef<
  React.ElementRef<typeof SelectPrimitive.ScrollDownButton>,
  React.ComponentPropsWithoutRef<typeof SelectPrimitive.ScrollDownButton>
>(({ className, ...props }, ref) => (
  <SelectPrimitive.ScrollDownButton
    ref={ref}
    className={cn(
      "flex cursor-default items-center justify-center py-1",
      className
    )}
    {...props}
  >
    <ChevronDown className="h-4 w-4" />
  </SelectPrimitive.ScrollDownButton>
));
SelectScrollDownButton.displayName =
  SelectPrimitive.ScrollDownButton.displayName;

/**
 * Select Content 组件（下拉内容）
 */
const SelectContent = forwardRef<
  React.ElementRef<typeof SelectPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof SelectPrimitive.Content> & {
    disableAnimation?: boolean;
  }
>(
  (
    {
      className,
      children,
      position = "popper",
      disableAnimation = false,
      ...props
    },
    ref
  ) => {
    const transition = useTransition();

    return (
      <SelectPrimitive.Portal>
        <SelectPrimitive.Content
          ref={ref}
          asChild
          position={position}
          {...props}
        >
          <motion.div
            className={cn(
              "relative z-50 max-h-96 min-w-[8rem] overflow-hidden rounded-lg border shadow-lg",
              "bg-[var(--theme-bg-primary)] border-[var(--theme-border-primary)]",
              position === "popper" &&
                "data-[side=bottom]:translate-y-1 data-[side=left]:-translate-x-1 data-[side=right]:translate-x-1 data-[side=top]:-translate-y-1",
              className
            )}
            initial={
              disableAnimation ? undefined : { opacity: 0, scale: 0.95, y: -10 }
            }
            animate={disableAnimation ? undefined : { opacity: 1, scale: 1, y: 0 }}
            exit={
              disableAnimation ? undefined : { opacity: 0, scale: 0.95, y: -10 }
            }
            transition={transition}
          >
            <SelectScrollUpButton />
            <SelectPrimitive.Viewport
              className={cn(
                "p-1",
                position === "popper" &&
                  "h-[var(--radix-select-trigger-height)] w-full min-w-[var(--radix-select-trigger-width)]"
              )}
            >
              {children}
            </SelectPrimitive.Viewport>
            <SelectScrollDownButton />
          </motion.div>
        </SelectPrimitive.Content>
      </SelectPrimitive.Portal>
    );
  }
);
SelectContent.displayName = SelectPrimitive.Content.displayName;

/**
 * Select Label 组件
 */
const SelectLabel = forwardRef<
  React.ElementRef<typeof SelectPrimitive.Label>,
  React.ComponentPropsWithoutRef<typeof SelectPrimitive.Label>
>(({ className, ...props }, ref) => (
  <SelectPrimitive.Label
    ref={ref}
    className={cn(
      "py-1.5 pl-8 pr-2 text-sm font-semibold text-[var(--theme-text-primary)]",
      className
    )}
    {...props}
  />
));
SelectLabel.displayName = SelectPrimitive.Label.displayName;

/**
 * Select Item 组件（选项）
 */
const SelectItem = forwardRef<
  React.ElementRef<typeof SelectPrimitive.Item>,
  React.ComponentPropsWithoutRef<typeof SelectPrimitive.Item> & {
    disableAnimation?: boolean;
  }
>(({ className, children, disableAnimation = false, ...props }, ref) => {
  const transition = useTransition();
  const motionProps: Partial<HTMLMotionProps<"div">> = disableAnimation
    ? {}
    : {
        whileHover: { x: 2 },
        transition,
      };

  return (
    <SelectPrimitive.Item
      ref={ref}
      asChild
      {...props}
    >
      {disableAnimation ? (
        <div
          className={cn(
            "relative flex w-full cursor-pointer select-none items-center rounded-md py-1.5 pl-8 pr-2 text-sm outline-none",
            "text-[var(--theme-text-primary)]",
            "hover:bg-[var(--theme-bg-hover)]",
            "focus:bg-[var(--theme-bg-hover)]",
            "data-[disabled]:pointer-events-none data-[disabled]:opacity-50",
            "transition-colors duration-200",
            className
          )}
        >
          <span className="absolute left-2 flex h-3.5 w-3.5 items-center justify-center">
            <SelectPrimitive.ItemIndicator>
              <Check className="h-4 w-4 text-[var(--theme-accent-primary)]" />
            </SelectPrimitive.ItemIndicator>
          </span>
          <SelectPrimitive.ItemText>{children}</SelectPrimitive.ItemText>
        </div>
      ) : (
        <motion.div
          className={cn(
            "relative flex w-full cursor-pointer select-none items-center rounded-md py-1.5 pl-8 pr-2 text-sm outline-none",
            "text-[var(--theme-text-primary)]",
            "hover:bg-[var(--theme-bg-hover)]",
            "focus:bg-[var(--theme-bg-hover)]",
            "data-[disabled]:pointer-events-none data-[disabled]:opacity-50",
            "transition-colors duration-200",
            className
          )}
          {...motionProps}
        >
          <span className="absolute left-2 flex h-3.5 w-3.5 items-center justify-center">
            <SelectPrimitive.ItemIndicator>
              <Check className="h-4 w-4 text-[var(--theme-accent-primary)]" />
            </SelectPrimitive.ItemIndicator>
          </span>
          <SelectPrimitive.ItemText>{children}</SelectPrimitive.ItemText>
        </motion.div>
      )}
    </SelectPrimitive.Item>
  );
});
SelectItem.displayName = SelectPrimitive.Item.displayName;

/**
 * Select Separator 组件
 */
const SelectSeparator = forwardRef<
  React.ElementRef<typeof SelectPrimitive.Separator>,
  React.ComponentPropsWithoutRef<typeof SelectPrimitive.Separator>
>(({ className, ...props }, ref) => (
  <SelectPrimitive.Separator
    ref={ref}
    className={cn(
      "-mx-1 my-1 h-px bg-[var(--theme-border-primary)]",
      className
    )}
    {...props}
  />
));
SelectSeparator.displayName = SelectPrimitive.Separator.displayName;

export {
  Select,
  SelectGroup,
  SelectValue,
  SelectTrigger,
  SelectContent,
  SelectLabel,
  SelectItem,
  SelectSeparator,
  SelectScrollUpButton,
  SelectScrollDownButton,
};
