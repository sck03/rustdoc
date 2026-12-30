import { Suspense } from "react";
import { Routes } from "react-router";
import { FileUploadPolicyProvider } from "../ui/FileUploadPolicy.tsx";
import { getDefaultWorkspaceRoute } from "./productEdition.ts";
import { createWorkspaceRouteExtras, createWorkspaceRoutes } from "./workspace-routes/registry.tsx";
import { NoModuleAccessPage, RouteLoadingPanel } from "./workspace-routes/routePages.tsx";
import type { AppWorkspaceRoutesProps, WorkspaceRouteContext } from "./workspace-routes/types.ts";

export function AppWorkspaceRoutes({ routeAccessAllowed, ...props }: AppWorkspaceRoutesProps) {
  if (!routeAccessAllowed) {
    return <NoModuleAccessPage />;
  }

  const context: WorkspaceRouteContext = {
    ...props,
    defaultRoute: getDefaultWorkspaceRoute(props.user.capabilities),
  };
  return (
    <FileUploadPolicyProvider client={props.client}>
      <Suspense fallback={<RouteLoadingPanel />}>
        {createWorkspaceRouteExtras(context)}
        <Routes>{createWorkspaceRoutes(context)}</Routes>
      </Suspense>
    </FileUploadPolicyProvider>
  );
}
