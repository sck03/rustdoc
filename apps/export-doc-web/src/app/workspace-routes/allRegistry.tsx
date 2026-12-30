import { createBusinessWorkspaceRoutes } from "./businessRoutes.tsx";
import { createCoreWorkspaceRoutes } from "./coreRoutes.tsx";
import { createSingleWindowWorkspaceRoutes } from "./singleWindowRoutes.tsx";
import type { WorkspaceRouteContext } from "./types.ts";

export { createWorkspaceRouteExtras } from "./businessRoutes.tsx";

export function createWorkspaceRoutes(context: WorkspaceRouteContext) {
  return <>
    {createCoreWorkspaceRoutes(context)}
    {createBusinessWorkspaceRoutes(context)}
    {createSingleWindowWorkspaceRoutes(context)}
  </>;
}
