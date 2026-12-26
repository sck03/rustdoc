import { useQuery } from "@tanstack/react-query";
import type { ApiUserDto, ExportDocManagerApiClient } from "../../api/index.ts";
import { usePermission } from "../../app/PermissionAccessContext.tsx";
import { queryPollingInterval } from "../../api/queryPollingPolicy.ts";

export function usePersonalToday(client: ExportDocManagerApiClient, user: ApiUserDto) {
  const overview = useQuery({ queryKey: ["personal",user.id,user.contextId,user.permissionSchemeVersion,"overview",user.businessDate],
    queryFn: ({signal})=>client.getPersonalOverview({signal}),gcTime:0,
    refetchInterval:query=>queryPollingInterval(query,60_000),refetchIntervalInBackground:false });
  const information = usePermission("common.information","view").allowed && (user.capabilities.availableFeatures??[]).includes("information");
  const articles = useQuery({ queryKey:["information",user.id,user.contextId,user.permissionSchemeVersion,"today-preview",user.businessDate],
    enabled:information,gcTime:0,queryFn:({signal})=>client.listInformation({view:"digest",pageSize:3},{signal}),
    refetchInterval:query=>queryPollingInterval(query,60_000),refetchIntervalInBackground:false });
  const business=(user.capabilities.availableFeatures??[]).includes("worklist");
  const worklist=useQuery({queryKey:["worklist",user.id,user.contextId,user.permissionSchemeVersion,"today-preview"],
    enabled:business,gcTime:0,queryFn:({signal})=>client.getWorklist({pageNumber:1,pageSize:3,includeSummary:true},{signal}),
    refetchInterval:query=>queryPollingInterval(query,60_000),refetchIntervalInBackground:false});
  return {overview,information,articles,business,worklist};
}
