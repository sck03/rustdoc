import { createCoreWorkspaceRoutes } from "./coreRoutes.tsx";
import { createSingleWindowWorkspaceRoutes } from "./singleWindowRoutes.tsx";
import type { WorkspaceRouteContext } from "./types.ts";

export function createWorkspaceRouteExtras(_context: WorkspaceRouteContext) {
  return null;
}

export function createWorkspaceRoutes(context: WorkspaceRouteContext) {
  return <>
    {createCoreWorkspaceRoutes(context)}
    {createSingleWindowWorkspaceRoutes(context)}
  </>;
}
