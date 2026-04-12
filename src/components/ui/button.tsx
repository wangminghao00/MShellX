"use client";

import { forwardRef } from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@utils/cn";

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 rounded-xl font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--app-focus-ring-strong)] focus-visible:ring-offset-2 focus-visible:ring-offset-[color:var(--app-focus-offset)] disabled:pointer-events-none disabled:opacity-50 relative overflow-hidden border border-transparent",
  {
    variants: {
      variant: {
        default:
          "bg-[linear-gradient(135deg,var(--theme-accent-primary),color-mix(in_srgb,var(--theme-accent-secondary)_18%,var(--theme-accent-primary)_82%))] text-[var(--theme-bg-primary)] shadow-[0_10px_24px_color-mix(in_srgb,var(--theme-accent-primary)_22%,transparent)] hover:brightness-[1.02] active:brightness-[0.96]",
        secondary:
          "bg-[color:var(--app-control-bg)] text-[var(--theme-text-primary)] border-[color:var(--app-control-border)] shadow-[inset_0_1px_0_color-mix(in_srgb,white_24%,transparent)] hover:bg-[color:var(--app-control-hover)] active:bg-[color:var(--theme-bg-active)]",
        outline:
          "border-[color:color-mix(in_srgb,var(--theme-accent-primary)_42%,var(--theme-border-primary)_58%)] bg-[color:color-mix(in_srgb,var(--theme-bg-primary)_56%,transparent)] text-[var(--theme-accent-primary)] hover:bg-[color:color-mix(in_srgb,var(--theme-accent-primary)_10%,var(--theme-bg-primary)_90%)] active:bg-[color:color-mix(in_srgb,var(--theme-accent-primary)_16%,var(--theme-bg-primary)_84%)]",
        ghost:
          "bg-transparent text-[var(--theme-text-primary)] hover:bg-[color:var(--app-control-hover)] active:bg-[color:var(--theme-bg-active)]",
        destructive:
          "bg-[linear-gradient(135deg,var(--theme-error),color-mix(in_srgb,var(--theme-error)_84%,black_16%))] text-[var(--theme-bg-primary)] shadow-[0_10px_22px_color-mix(in_srgb,var(--theme-error)_20%,transparent)] hover:brightness-[1.02] active:brightness-[0.96]",
        success:
          "bg-[linear-gradient(135deg,var(--theme-success),color-mix(in_srgb,var(--theme-success)_82%,black_18%))] text-[var(--theme-bg-primary)] shadow-[0_10px_22px_color-mix(in_srgb,var(--theme-success)_18%,transparent)] hover:brightness-[1.02] active:brightness-[0.96]",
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
  },
);

export interface ButtonProps
  extends Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "color">,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
  loading?: boolean;
  disableAnimation?: boolean;
}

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
    ref,
  ) => {
    const animationClassName = disableAnimation
      ? "transition-none"
      : "transition-transform duration-150 motion-safe:hover:scale-[1.02] motion-safe:active:scale-[0.98]";

    if (asChild) {
      return (
        <Slot
          className={cn(buttonVariants({ variant, size, className }), animationClassName)}
          ref={ref}
          {...props}
        >
          {children}
        </Slot>
      );
    }

    return (
      <button
        className={cn(buttonVariants({ variant, size, className }), animationClassName)}
        ref={ref}
        disabled={disabled || loading}
        {...props}
      >
        {loading ? (
          <svg
            className="h-4 w-4 animate-spin"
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
        ) : null}
        {children}
      </button>
    );
  },
);

Button.displayName = "Button";

export { Button, buttonVariants };
