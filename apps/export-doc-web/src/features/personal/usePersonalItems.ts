import { useQuery } from "@tanstack/react-query";
import type { ApiUserDto, ExportDocManagerApiClient, ListPersonalItemsRequest } from "../../api/index.ts";
import { queryPollingInterval } from "../../api/queryPollingPolicy.ts";
export function usePersonalItems(client:ExportDocManagerApiClient,user:ApiUserDto,request:ListPersonalItemsRequest,enabled=true) {
  return useQuery({queryKey:["personal",user.id,user.contextId,user.permissionSchemeVersion,request],
    queryFn:({signal})=>client.listPersonalItems(request,{signal}),enabled,gcTime:0,
    refetchInterval:query=>queryPollingInterval(query,60_000),refetchIntervalInBackground:false});
}
