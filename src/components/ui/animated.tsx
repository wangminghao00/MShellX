import type { HTMLAttributes, ReactNode } from "react";
import { motion, type HTMLMotionProps } from "framer-motion";
import { useTransition, useVariants } from "@hooks/app/use-animation-config";
import * as variants from "./animation-variants";

/**
 * 动画组件基础属性
 */
interface AnimatedComponentProps extends Omit<HTMLMotionProps<"div">, "variants"> {
  children: ReactNode;
  /** 是否禁用动画（覆盖全局设置） */
  disableAnimation?: boolean;
}

function renderStaticDiv(
  props: Omit<AnimatedComponentProps, "disableAnimation">,
) {
  return <div {...(props as HTMLAttributes<HTMLDivElement>)} />;
}

// ============ 淡入动画组件 ============

/**
 * 淡入动画组件
 */
export function AnimatedFadeIn({
  children,
  disableAnimation,
  ...props
}: AnimatedComponentProps) {
  const transition = useTransition();
  const animationVariants = useVariants(variants.fadeIn);

  if (disableAnimation) {
    return renderStaticDiv({ ...props, children });
  }

  return (
    <motion.div
      variants={animationVariants}
      initial="initial"
      animate="animate"
      exit="exit"
      transition={transition}
      {...props}
    >
      {children}
    </motion.div>
  );
}

// ============ 滑动动画组件 ============

/**
 * 从上滑入组件
 */
export function AnimatedSlideInFromTop({
  children,
  disableAnimation,
  ...props
}: AnimatedComponentProps) {
  const transition = useTransition();
  const animationVariants = useVariants(variants.slideInFromTop);

  if (disableAnimation) {
    return renderStaticDiv({ ...props, children });
  }

  return (
    <motion.div
      variants={animationVariants}
      initial="initial"
      animate="animate"
      exit="exit"
      transition={transition}
      {...props}
    >
      {children}
    </motion.div>
  );
}

/**
 * 从下滑入组件
 */
export function AnimatedSlideInFromBottom({
  children,
  disableAnimation,
  ...props
}: AnimatedComponentProps) {
  const transition = useTransition();
  const animationVariants = useVariants(variants.slideInFromBottom);

  if (disableAnimation) {
    return renderStaticDiv({ ...props, children });
  }

  return (
    <motion.div
      variants={animationVariants}
      initial="initial"
      animate="animate"
      exit="exit"
      transition={transition}
      {...props}
    >
      {children}
    </motion.div>
  );
}

/**
 * 从左滑入组件
 */
export function AnimatedSlideInFromLeft({
  children,
  disableAnimation,
  ...props
}: AnimatedComponentProps) {
  const transition = useTransition();
  const animationVariants = useVariants(variants.slideInFromLeft);

  if (disableAnimation) {
    return renderStaticDiv({ ...props, children });
  }

  return (
    <motion.div
      variants={animationVariants}
      initial="initial"
      animate="animate"
      exit="exit"
      transition={transition}
      {...props}
    >
      {children}
    </motion.div>
  );
}

/**
 * 从右滑入组件
 */
export function AnimatedSlideInFromRight({
  children,
  disableAnimation,
  ...props
}: AnimatedComponentProps) {
  const transition = useTransition();
  const animationVariants = useVariants(variants.slideInFromRight);

  if (disableAnimation) {
    return renderStaticDiv({ ...props, children });
  }

  return (
    <motion.div
      variants={animationVariants}
      initial="initial"
      animate="animate"
      exit="exit"
      transition={transition}
      {...props}
    >
      {children}
    </motion.div>
  );
}

/**
 * 向上滑动组件
 */
export function AnimatedSlideUp({
  children,
  disableAnimation,
  ...props
}: AnimatedComponentProps) {
  const transition = useTransition();
  const animationVariants = useVariants(variants.slideUp);

  if (disableAnimation) {
    return renderStaticDiv({ ...props, children });
  }

  return (
    <motion.div
      variants={animationVariants}
      initial="initial"
      animate="animate"
      exit="exit"
      transition={transition}
      {...props}
    >
      {children}
    </motion.div>
  );
}

// ============ 缩放动画组件 ============

/**
 * 缩放进入组件
 */
export function AnimatedScaleIn({
  children,
  disableAnimation,
  ...props
}: AnimatedComponentProps) {
  const transition = useTransition();
  const animationVariants = useVariants(variants.scaleIn);

  if (disableAnimation) {
    return renderStaticDiv({ ...props, children });
  }

  return (
    <motion.div
      variants={animationVariants}
      initial="initial"
      animate="animate"
      exit="exit"
      transition={transition}
      {...props}
    >
      {children}
    </motion.div>
  );
}

// ============ 组合动画组件 ============

/**
 * 滑动缩放进入组件
 */
export function AnimatedSlideScaleIn({
  children,
  disableAnimation,
  ...props
}: AnimatedComponentProps) {
  const transition = useTransition();
  const animationVariants = useVariants(variants.slideScaleIn);

  if (disableAnimation) {
    return renderStaticDiv({ ...props, children });
  }

  return (
    <motion.div
      variants={animationVariants}
      initial="initial"
      animate="animate"
      exit="exit"
      transition={transition}
      {...props}
    >
      {children}
    </motion.div>
  );
}

// ============ 列表动画组件 ============

/**
 * 列表容器组件
 */
export function AnimatedList({
  children,
  disableAnimation,
  ...props
}: AnimatedComponentProps) {
  const transition = useTransition();
  const animationVariants = useVariants(variants.listContainer);

  if (disableAnimation) {
    return renderStaticDiv({ ...props, children });
  }

  return (
    <motion.div
      variants={animationVariants}
      initial="initial"
      animate="animate"
      exit="exit"
      transition={transition}
      {...props}
    >
      {children}
    </motion.div>
  );
}

/**
 * 列表项组件
 */
export function AnimatedListItem({
  children,
  disableAnimation,
  ...props
}: AnimatedComponentProps) {
  const animationVariants = useVariants(variants.listItem);

  if (disableAnimation) {
    return renderStaticDiv({ ...props, children });
  }

  return (
    <motion.div variants={animationVariants} {...props}>
      {children}
    </motion.div>
  );
}

// ============ 卡片动画组件 ============

/**
 * 卡片组件（带悬停动画）
 */
export function AnimatedCard({
  children,
  disableAnimation,
  ...props
}: AnimatedComponentProps) {
  const transition = useTransition();

  if (disableAnimation) {
    return renderStaticDiv({ ...props, children });
  }

  return (
    <motion.div
      initial="rest"
      whileHover="hover"
      whileTap="tap"
      variants={variants.cardHover}
      transition={transition}
      {...props}
    >
      {children}
    </motion.div>
  );
}

// ============ 按钮动画组件 ============

/**
 * 按钮组件（带点击动画）
 */
export function AnimatedButton({
  children,
  disableAnimation,
  ...props
}: AnimatedComponentProps) {
  const transition = useTransition();

  if (disableAnimation) {
    return renderStaticDiv({ ...props, children });
  }

  return (
    <motion.div
      initial="rest"
      whileHover="hover"
      whileTap="tap"
      variants={variants.buttonTap}
      transition={transition}
      {...props}
    >
      {children}
    </motion.div>
  );
}

// ============ 对话框动画组件 ============

/**
 * 对话框背景组件
 */
export function AnimatedDialogOverlay({
  children,
  disableAnimation,
  ...props
}: AnimatedComponentProps) {
  const transition = useTransition();
  const animationVariants = useVariants(variants.dialogOverlay);

  if (disableAnimation) {
    return renderStaticDiv({ ...props, children });
  }

  return (
    <motion.div
      variants={animationVariants}
      initial="initial"
      animate="animate"
      exit="exit"
      transition={transition}
      {...props}
    >
      {children}
    </motion.div>
  );
}

/**
 * 对话框内容组件
 */
export function AnimatedDialogContent({
  children,
  disableAnimation,
  ...props
}: AnimatedComponentProps) {
  const transition = useTransition();
  const animationVariants = useVariants(variants.dialogContent);

  if (disableAnimation) {
    return renderStaticDiv({ ...props, children });
  }

  return (
    <motion.div
      variants={animationVariants}
      initial="initial"
      animate="animate"
      exit="exit"
      transition={transition}
      {...props}
    >
      {children}
    </motion.div>
  );
}

// ============ 侧边栏动画组件 ============

/**
 * 左侧边栏组件
 */
export function AnimatedSidebarLeft({
  children,
  disableAnimation,
  ...props
}: AnimatedComponentProps) {
  const transition = useTransition();
  const animationVariants = useVariants(variants.sidebarLeft);

  if (disableAnimation) {
    return renderStaticDiv({ ...props, children });
  }

  return (
    <motion.div
      variants={animationVariants}
      initial="initial"
      animate="animate"
      exit="exit"
      transition={transition}
      {...props}
    >
      {children}
    </motion.div>
  );
}

/**
 * 右侧边栏组件
 */
export function AnimatedSidebarRight({
  children,
  disableAnimation,
  ...props
}: AnimatedComponentProps) {
  const transition = useTransition();
  const animationVariants = useVariants(variants.sidebarRight);

  if (disableAnimation) {
    return renderStaticDiv({ ...props, children });
  }

  return (
    <motion.div
      variants={animationVariants}
      initial="initial"
      animate="animate"
      exit="exit"
      transition={transition}
      {...props}
    >
      {children}
    </motion.div>
  );
}

// ============ 折叠动画组件 ============

/**
 * 折叠组件
 */
export function AnimatedCollapse({
  children,
  disableAnimation,
  ...props
}: AnimatedComponentProps) {
  const transition = useTransition();
  const animationVariants = useVariants(variants.collapse);

  if (disableAnimation) {
    return renderStaticDiv({ ...props, children });
  }

  return (
    <motion.div
      variants={animationVariants}
      initial="initial"
      animate="animate"
      exit="exit"
      transition={transition}
      style={{ overflow: "hidden" }}
      {...props}
    >
      {children}
    </motion.div>
  );
}

// ============ 页面切换组件 ============

/**
 * 页面切换组件
 */
export function AnimatedPage({
  children,
  disableAnimation,
  ...props
}: AnimatedComponentProps) {
  const transition = useTransition();
  const animationVariants = useVariants(variants.pageTransition);

  if (disableAnimation) {
    return renderStaticDiv({ ...props, children });
  }

  return (
    <motion.div
      variants={animationVariants}
      initial="initial"
      animate="animate"
      exit="exit"
      transition={transition}
      {...props}
    >
      {children}
    </motion.div>
  );
}
