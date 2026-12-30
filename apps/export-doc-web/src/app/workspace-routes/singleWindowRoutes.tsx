import { Route } from "react-router";
import { lazyNamed } from "./lazyNamed.ts";
import type { WorkspaceRouteContext } from "./types.ts";

const SingleWindowRoute = lazyNamed(() => import("../../features/single-window/SingleWindowPages.tsx"), "SingleWindowRoute");
const SingleWindowOperationCenterPage = lazyNamed(
  () => import("../../features/single-window/SingleWindowPages.tsx"), "SingleWindowOperationCenterPage",
);
const SingleWindowOperationCenterDetailPage = lazyNamed(
  () => import("../../features/single-window/SingleWindowPages.tsx"), "SingleWindowOperationCenterDetailPage",
);
const SingleWindowReferenceCatalogPage = lazyNamed(
  () => import("../../features/single-window/SingleWindowReferenceCatalogPage.tsx"), "SingleWindowReferenceCatalogPage",
);
const CustomsCooPage = lazyNamed(() => import("../../features/single-window/CustomsCooPage.tsx"), "CustomsCooPage");
const SingleWindowSourcesPage = lazyNamed(() => import("../../features/single-window/SingleWindowSourcesPage.tsx"), "SingleWindowSourcesPage");
const AgentConsignmentPage = lazyNamed(() => import("../../features/single-window/AgentConsignmentPage.tsx"), "AgentConsignmentPage");

export function createSingleWindowWorkspaceRoutes({ client }: WorkspaceRouteContext) {
  return <>
    <Route path="/single-window" element={<SingleWindowRoute />} />
    <Route path="/single-window/operation-center" element={<SingleWindowOperationCenterPage client={client} />} />
    <Route path="/single-window/operation-center/:batchId" element={<SingleWindowOperationCenterDetailPage client={client} />} />
    <Route path="/single-window/reference-catalog" element={<SingleWindowReferenceCatalogPage client={client} />} />
    <Route path="/single-window/sources" element={<SingleWindowSourcesPage client={client} />} />
    <Route path="/single-window/coo/:sourceId" element={<CustomsCooPage client={client} />} />
    <Route path="/single-window/acd/:sourceId" element={<AgentConsignmentPage client={client} />} />
  </>;
}
