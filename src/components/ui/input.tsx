"use client";

import { forwardRef, type ReactNode } from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@utils/cn";

const inputVariants = cva(
  "flex min-w-0 w-full rounded-xl border transition-colors duration-200 file:border-0 file:bg-transparent file:text-sm file:font-medium placeholder:text-[var(--theme-text-tertiary)] focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50",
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
        sm: "h-8 px-3 py-1 text-sm",
        md: "h-10 px-4 py-2 text-sm",
        lg: "h-11 px-4 py-2 text-base",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "md",
    },
  },
);

export interface InputProps
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, "size">,
    VariantProps<typeof inputVariants> {
  leftIcon?: ReactNode;
  rightIcon?: ReactNode;
  disableAnimation?: boolean;
  error?: string;
  helperText?: string;
}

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
    ref,
  ) => {
    const finalVariant = error ? "error" : variant;
    const animationClassName = disableAnimation
      ? "transition-none"
      : "transition-[box-shadow,border-color,background-color] duration-200";

    const inputElement = (
      <input
        type={type}
        className={cn(
          inputVariants({ variant: finalVariant, size, className }),
          animationClassName,
          leftIcon ? "pl-10" : "",
          rightIcon ? "pr-10" : "",
        )}
        ref={ref}
        {...props}
      />
    );

    return (
      <div className={cn("min-w-0 w-full", leftIcon || rightIcon ? "relative" : "")}>
        {leftIcon ? (
          <div className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--theme-text-tertiary)]">
            {leftIcon}
          </div>
        ) : null}
        {inputElement}
        {rightIcon ? (
          <div className="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--theme-text-tertiary)]">
            {rightIcon}
          </div>
        ) : null}
        {error ? (
          <p className="mt-1 text-xs text-[var(--theme-error)]">{error}</p>
        ) : null}
        {!error && helperText ? (
          <p className="mt-1 text-xs text-[var(--theme-text-tertiary)]">{helperText}</p>
        ) : null}
      </div>
    );
  },
);

Input.displayName = "Input";

const textareaVariants = cva(
  "flex min-h-[80px] min-w-0 w-full rounded-xl border transition-colors duration-200 placeholder:text-[var(--theme-text-tertiary)] focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50 resize-none",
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
  },
);

export interface TextareaProps
  extends React.TextareaHTMLAttributes<HTMLTextAreaElement>,
    VariantProps<typeof textareaVariants> {
  disableAnimation?: boolean;
  error?: string;
  helperText?: string;
}

const Textarea = forwardRef<HTMLTextAreaElement, TextareaProps>(
  (
    { className, variant, size, disableAnimation = false, error, helperText, ...props },
    ref,
  ) => {
    const finalVariant = error ? "error" : variant;
    const animationClassName = disableAnimation
      ? "transition-none"
      : "transition-[box-shadow,border-color,background-color] duration-200";

    return (
      <div className="min-w-0 w-full">
        <textarea
          className={cn(
            textareaVariants({ variant: finalVariant, size, className }),
            animationClassName,
          )}
          ref={ref}
          {...props}
        />
        {error ? (
          <p className="mt-1 text-xs text-[var(--theme-error)]">{error}</p>
        ) : null}
        {!error && helperText ? (
          <p className="mt-1 text-xs text-[var(--theme-text-tertiary)]">{helperText}</p>
        ) : null}
      </div>
    );
  },
);

Textarea.displayName = "Textarea";

export { Input, Textarea, inputVariants, textareaVariants };
