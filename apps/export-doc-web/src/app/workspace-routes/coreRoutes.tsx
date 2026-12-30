import { Navigate, Route } from "react-router";
import { isDesktopBridgeAvailable } from "../../desktop/desktopBridge.ts";
import { lazyNamed } from "./lazyNamed.ts";
import { NoModuleAccessPage } from "./routePages.tsx";
import type { WorkspaceRouteContext } from "./types.ts";

const UpdateCenterPage = lazyNamed(() => import("../../features/system/UpdateCenterPage.tsx"), "UpdateCenterPage");
const LicensePage = lazyNamed(() => import("../../features/system/LicensePage.tsx"), "LicensePage");
const AboutPage = lazyNamed(() => import("../../features/system/AboutPage.tsx"), "AboutPage");
const SettingsPage = lazyNamed(() => import("../../features/settings/SettingsPage.tsx"), "SettingsPage");

export function createCoreWorkspaceRoutes({ activeProduct, client, defaultRoute, sessionToken, user }: WorkspaceRouteContext) {
  return <>
    <Route path="/" element={<Navigate to={defaultRoute} replace />} />
    <Route path="/system/update" element={<UpdateCenterPage client={client} sessionToken={sessionToken} />} />
    <Route path="/system/license" element={<LicensePage client={client} />} />
    <Route path="/system/about" element={<AboutPage client={client} product={activeProduct} />} />
    <Route path="/access-denied" element={<NoModuleAccessPage />} />
    <Route path="/settings" element={<SettingsPage
      client={client}
      canManageSettings={user.capabilities.canManageSettings === true}
      canManageUsers={user.capabilities.canManageUsers === true}
      canUseDocumentWorkspace={user.capabilities.canUseDocumentWorkspace === true}
      isDesktopRuntime={isDesktopBridgeAvailable()}
      productEdition={user.capabilities.productEdition}
    />} />
    <Route path="*" element={<Navigate to={defaultRoute} replace />} />
  </>;
}
