import type { ApiUserDto, ExportDocManagerApiClient } from "../../api/index.ts";
import type { ProductEditionPresentation } from "../productEdition.ts";

export interface WorkspaceRouteContext {
  activeProduct: ProductEditionPresentation;
  canManageAuditLogs: boolean;
  client: ExportDocManagerApiClient;
  user: ApiUserDto;
  sessionToken: string;
  defaultRoute: string;
}

export type AppWorkspaceRoutesProps = Omit<WorkspaceRouteContext, "defaultRoute"> & {
  routeAccessAllowed: boolean;
};
