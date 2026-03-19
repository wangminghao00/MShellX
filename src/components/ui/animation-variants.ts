import type { Variants, Transition } from "framer-motion";

/**
 * 动画变体库
 *
 * 提供统一的动画变体定义，配合 useAnimationConfig 使用
 * 所有变体都会自动应用用户的动画预设配置
 */

// ============ 淡入淡出动画 ============

/**
 * 淡入动画
 */
export const fadeIn: Variants = {
  initial: {
    opacity: 0,
  },
  animate: {
    opacity: 1,
  },
  exit: {
    opacity: 0,
  },
};

/**
 * 淡入动画（带延迟）
 */
export const fadeInDelayed: Variants = {
  initial: {
    opacity: 0,
  },
  animate: {
    opacity: 1,
    transition: {
      delay: 0.1,
    },
  },
  exit: {
    opacity: 0,
  },
};

// ============ 滑动动画 ============

/**
 * 从上滑入
 */
export const slideInFromTop: Variants = {
  initial: {
    opacity: 0,
    y: -20,
  },
  animate: {
    opacity: 1,
    y: 0,
  },
  exit: {
    opacity: 0,
    y: -20,
  },
};

/**
 * 从下滑入
 */
export const slideInFromBottom: Variants = {
  initial: {
    opacity: 0,
    y: 20,
  },
  animate: {
    opacity: 1,
    y: 0,
  },
  exit: {
    opacity: 0,
    y: 20,
  },
};

/**
 * 从左滑入
 */
export const slideInFromLeft: Variants = {
  initial: {
    opacity: 0,
    x: -20,
  },
  animate: {
    opacity: 1,
    x: 0,
  },
  exit: {
    opacity: 0,
    x: -20,
  },
};

/**
 * 从右滑入
 */
export const slideInFromRight: Variants = {
  initial: {
    opacity: 0,
    x: 20,
  },
  animate: {
    opacity: 1,
    x: 0,
  },
  exit: {
    opacity: 0,
    x: 20,
  },
};

/**
 * 向上滑出（用于列表项）
 */
export const slideUp: Variants = {
  initial: {
    opacity: 0,
    y: 10,
  },
  animate: {
    opacity: 1,
    y: 0,
  },
  exit: {
    opacity: 0,
    y: -10,
  },
};

// ============ 缩放动画 ============

/**
 * 缩放进入
 */
export const scaleIn: Variants = {
  initial: {
    opacity: 0,
    scale: 0.95,
  },
  animate: {
    opacity: 1,
    scale: 1,
  },
  exit: {
    opacity: 0,
    scale: 0.95,
  },
};

/**
 * 缩放进入（从小）
 */
export const scaleInFromSmall: Variants = {
  initial: {
    opacity: 0,
    scale: 0.8,
  },
  animate: {
    opacity: 1,
    scale: 1,
  },
  exit: {
    opacity: 0,
    scale: 0.8,
  },
};

/**
 * 缩放进入（从大）
 */
export const scaleInFromLarge: Variants = {
  initial: {
    opacity: 0,
    scale: 1.1,
  },
  animate: {
    opacity: 1,
    scale: 1,
  },
  exit: {
    opacity: 0,
    scale: 1.1,
  },
};

// ============ 组合动画 ============

/**
 * 滑动 + 缩放进入（从下）
 */
export const slideScaleIn: Variants = {
  initial: {
    opacity: 0,
    y: 20,
    scale: 0.95,
  },
  animate: {
    opacity: 1,
    y: 0,
    scale: 1,
  },
  exit: {
    opacity: 0,
    y: 20,
    scale: 0.95,
  },
};

/**
 * 滑动 + 模糊进入
 */
export const slideBlurIn: Variants = {
  initial: {
    opacity: 0,
    y: 20,
    filter: "blur(4px)",
  },
  animate: {
    opacity: 1,
    y: 0,
    filter: "blur(0px)",
  },
  exit: {
    opacity: 0,
    y: 20,
    filter: "blur(4px)",
  },
};

// ============ 旋转动画 ============

/**
 * 旋转进入
 */
export const rotateIn: Variants = {
  initial: {
    opacity: 0,
    rotate: -10,
  },
  animate: {
    opacity: 1,
    rotate: 0,
  },
  exit: {
    opacity: 0,
    rotate: 10,
  },
};

// ============ 弹跳动画 ============

/**
 * 弹跳进入
 */
export const bounceIn: Variants = {
  initial: {
    opacity: 0,
    scale: 0.3,
  },
  animate: {
    opacity: 1,
    scale: 1,
    transition: {
      type: "spring",
      stiffness: 300,
      damping: 20,
    },
  },
  exit: {
    opacity: 0,
    scale: 0.3,
  },
};

// ============ 列表动画 ============

/**
 * 列表容器动画
 */
export const listContainer: Variants = {
  initial: {},
  animate: {
    transition: {
      staggerChildren: 0.05,
    },
  },
  exit: {
    transition: {
      staggerChildren: 0.03,
      staggerDirection: -1,
    },
  },
};

/**
 * 列表项动画
 */
export const listItem: Variants = {
  initial: {
    opacity: 0,
    y: 10,
  },
  animate: {
    opacity: 1,
    y: 0,
  },
  exit: {
    opacity: 0,
    y: -10,
  },
};

// ============ 对话框动画 ============

/**
 * 对话框背景动画
 */
export const dialogOverlay: Variants = {
  initial: {
    opacity: 0,
  },
  animate: {
    opacity: 1,
  },
  exit: {
    opacity: 0,
  },
};

/**
 * 对话框内容动画
 */
export const dialogContent: Variants = {
  initial: {
    opacity: 0,
    scale: 0.95,
    y: 20,
  },
  animate: {
    opacity: 1,
    scale: 1,
    y: 0,
  },
  exit: {
    opacity: 0,
    scale: 0.95,
    y: 20,
  },
};

// ============ 侧边栏动画 ============

/**
 * 侧边栏滑入（从左）
 */
export const sidebarLeft: Variants = {
  initial: {
    x: "-100%",
  },
  animate: {
    x: 0,
  },
  exit: {
    x: "-100%",
  },
};

/**
 * 侧边栏滑入（从右）
 */
export const sidebarRight: Variants = {
  initial: {
    x: "100%",
  },
  animate: {
    x: 0,
  },
  exit: {
    x: "100%",
  },
};

// ============ 折叠动画 ============

/**
 * 折叠展开动画
 */
export const collapse: Variants = {
  initial: {
    height: 0,
    opacity: 0,
  },
  animate: {
    height: "auto",
    opacity: 1,
  },
  exit: {
    height: 0,
    opacity: 0,
  },
};

// ============ 卡片动画 ============

/**
 * 卡片悬停动画
 */
export const cardHover = {
  rest: {
    scale: 1,
    y: 0,
  },
  hover: {
    scale: 1.02,
    y: -4,
    transition: {
      duration: 0.2,
      ease: [0.22, 1, 0.36, 1],
    },
  },
  tap: {
    scale: 0.98,
  },
};

/**
 * 卡片光泽效果
 */
export const cardGlow = {
  rest: {
    boxShadow: "0 0 0 0 rgba(59, 130, 246, 0)",
  },
  hover: {
    boxShadow: "0 0 20px 0 rgba(59, 130, 246, 0.3)",
  },
};

// ============ 按钮动画 ============

/**
 * 按钮点击动画
 */
export const buttonTap = {
  rest: {
    scale: 1,
  },
  hover: {
    scale: 1.05,
  },
  tap: {
    scale: 0.95,
  },
};

/**
 * 按钮脉冲动画
 */
export const buttonPulse: Variants = {
  initial: {
    scale: 1,
  },
  animate: {
    scale: [1, 1.05, 1],
    transition: {
      duration: 2,
      repeat: Infinity,
      ease: "easeInOut",
    },
  },
};

// ============ 页面切换动画 ============

/**
 * 页面淡入
 */
export const pageTransition: Variants = {
  initial: {
    opacity: 0,
    y: 20,
  },
  animate: {
    opacity: 1,
    y: 0,
  },
  exit: {
    opacity: 0,
    y: -20,
  },
};

// ============ 工具函数 ============

/**
 * 创建延迟动画
 */
export function createDelayedVariant(
  baseVariant: Variants,
  delay: number
): Variants {
  return {
    ...baseVariant,
    animate: {
      ...baseVariant.animate,
      transition: {
        ...(typeof baseVariant.animate === "object" &&
        "transition" in baseVariant.animate
          ? baseVariant.animate.transition
          : {}),
        delay,
      },
    },
  };
}

/**
 * 创建交错动画配置
 */
export function createStaggerTransition(
  staggerDelay: number = 0.05
): Transition {
  return {
    staggerChildren: staggerDelay,
  };
}

/**
 * 创建弹簧动画配置
 */
export function createSpringTransition(
  stiffness: number = 300,
  damping: number = 20
): Transition {
  return {
    type: "spring",
    stiffness,
    damping,
  };
}
