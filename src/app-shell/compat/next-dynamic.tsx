import { Suspense, lazy, type ComponentType } from "react";

type DynamicLoader<P> = () => Promise<{ default: ComponentType<P> } | ComponentType<P>>;

type DynamicOptions = {
  ssr?: boolean;
};

export default function dynamic<P extends object>(
  loader: DynamicLoader<P>,
  options?: DynamicOptions,
) {
  void options;

  const LazyComponent = lazy(async () => {
    const loaded = await loader();
    if (typeof loaded === "function") {
      return { default: loaded };
    }
    if (loaded && typeof loaded === "object" && "default" in loaded) {
      return loaded;
    }
    return { default: loaded as ComponentType<P> };
  });

  return function DynamicComponent(props: P) {
    return (
      <Suspense fallback={null}>
        <LazyComponent {...props} />
      </Suspense>
    );
  };
}
