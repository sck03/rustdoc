import { type ComponentType, lazy, type LazyExoticComponent } from "react";

type NamedComponent<TModule, TExport extends keyof TModule> =
  TModule[TExport] extends ComponentType<infer TProps> ? ComponentType<TProps> : never;

export function lazyNamed<TModule extends Record<string, unknown>, TExport extends keyof TModule>(
  loader: () => Promise<TModule>,
  exportName: TExport,
): LazyExoticComponent<NamedComponent<TModule, TExport>> {
  return lazy(async () => ({
    default: (await loader())[exportName] as NamedComponent<TModule, TExport>,
  }));
}
