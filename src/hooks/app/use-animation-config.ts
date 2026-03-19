import { useMemo } from "react";
import { useConfigStore } from "@stores/config/use-config-store";
import { resolveEffectiveMotionEnabled, type AnimationPreset } from "@models/config";
import type { Transition, Variants } from "framer-motion";

/**
 * 动画配置
 */
export interface AnimationConfig {
  /** 动画时长（秒） */
  duration: number;
  /** 缓动曲线 */
  ease: number[];
  /** 是否启用动画 */
  enabled: boolean;
  /** Framer Motion 过渡配置 */
  transition: Transition;
}

/**
 * 动画预设配置映射
 */
const ANIMATION_PRESET_CONFIG: Record<AnimationPreset, Omit<AnimationConfig, "enabled" | "transition">> = {
  none: {
    duration: 0,
    ease: [0, 0, 1, 1], // linear (no animation)
  },
  gentle: {
    duration: 0.3,
    ease: [0.16, 1, 0.3, 1], // ease-out-quart - 柔和缓出
  },
  balanced: {
    duration: 0.22,
    ease: [0.22, 1, 0.36, 1], // ease-out-expo - 平衡流畅
  },
  vivid: {
    duration: 0.16,
    ease: [0.34, 1.56, 0.64, 1], // ease-out-back - 生动回弹
  },
  bouncy: {
    duration: 0.5,
    ease: [0.68, -0.55, 0.265, 1.55], // 弹跳效果
  },
  elastic: {
    duration: 0.6,
    ease: [0.175, 0.885, 0.32, 1.275], // 弹性效果
  },
};

/**
 * 动画配置 Hook
 *
 * 根据用户的动画预设和开关，返回统一的动画配置
 *
 * @example
 * ```tsx
 * function MyComponent() {
 *   const { transition, enabled } = useAnimationConfig();
 *
 *   return (
 *     <motion.div
 *       initial={{ opacity: 0 }}
 *       animate={{ opacity: 1 }}
 *       transition={transition}
 *     >
 *       内容
 *     </motion.div>
 *   );
 * }
 * ```
 */
export function useAnimationConfig(): AnimationConfig {
  const { config } = useConfigStore();
  const { animationPreset } = config;
  const motionEnabled = resolveEffectiveMotionEnabled(config);

  return useMemo(() => {
    const presetConfig = ANIMATION_PRESET_CONFIG[animationPreset];

    const transition: Transition = {
      duration: presetConfig.duration,
      ease: presetConfig.ease,
    };

    return {
      ...presetConfig,
      enabled: motionEnabled,
      transition,
    };
  }, [motionEnabled, animationPreset]);
}

/**
 * 获取带动画开关的过渡配置
 *
 * 如果动画被禁用，返回 duration: 0 的配置
 */
export function useTransition(customTransition?: Partial<Transition>): Transition {
  const { transition, enabled } = useAnimationConfig();

  return useMemo(() => {
    if (!enabled) {
      return { duration: 0 };
    }

    return {
      ...transition,
      ...customTransition,
    };
  }, [transition, enabled, customTransition]);
}

/**
 * 获取带动画开关的变体配置
 *
 * 如果动画被禁用，返回空变体
 */
export function useVariants<T extends Variants>(variants: T): T | Record<string, never> {
  const { enabled } = useAnimationConfig();

  return useMemo(() => {
    if (!enabled) {
      return {} as Record<string, never>;
    }
    return variants;
  }, [variants, enabled]);
}

/**
 * 动画持续时间工具函数
 */
export function useAnimationDuration(): {
  /** 快速动画（0.5x） */
  fast: number;
  /** 正常动画（1x） */
  normal: number;
  /** 慢速动画（1.5x） */
  slow: number;
  /** 超慢动画（2x） */
  slower: number;
} {
  const { duration, enabled } = useAnimationConfig();

  return useMemo(() => {
    if (!enabled) {
      return { fast: 0, normal: 0, slow: 0, slower: 0 };
    }

    return {
      fast: duration * 0.5,
      normal: duration,
      slow: duration * 1.5,
      slower: duration * 2,
    };
  }, [duration, enabled]);
}

/**
 * 获取 CSS 动画持续时间
 *
 * 返回可直接用于 CSS 的时间字符串
 */
export function useCSSAnimationDuration(): string {
  const { duration, enabled } = useAnimationConfig();

  return useMemo(() => {
    if (!enabled) return "0ms";
    return `${duration * 1000}ms`;
  }, [duration, enabled]);
}

/**
 * 获取 CSS 缓动曲线
 */
export function useCSSAnimationEase(): string {
  const { ease } = useAnimationConfig();

  return useMemo(() => {
    return `cubic-bezier(${ease.join(", ")})`;
  }, [ease]);
}
