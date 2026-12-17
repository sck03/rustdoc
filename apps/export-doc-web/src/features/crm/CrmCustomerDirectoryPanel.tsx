import { useEffect, useMemo, useState, type FormEvent } from "react";
import type { ApiCrmCustomerDto, ExportDocManagerApiClient } from "../../api/index.ts";
import { crmCustomerViews, queryKeys } from "../../api/queryKeys.ts";
import { currentLocalDateInputValue, isConcurrencyConflict, readApiError } from "../../ui/formUtils.ts";
import { useScopedMutation } from "../../ui/useScopedMutation.ts";
import { BusinessStatusBadge } from "../../ui/BusinessStatusBadge.tsx";
import { OperationFeedback, errorFeedback, successFeedback, warningFeedback, type OperationFeedbackState } from "../../ui/OperationFeedback.tsx";
import { TablePrimaryText } from "../../ui/TablePrimaryText.tsx";
import { ResponsiveTableFrame } from "../../ui/ResponsiveTable.tsx";
import { Pagination } from "../../ui/primitives/Pagination.tsx";
import { usePagedDirectoryQuery } from "../../ui/usePagedDirectoryQuery.ts";
import { downloadBlob } from "../../ui/downloadBlob.ts";
import { useDirectoryLocation } from "../../ui/useDirectoryLocation.ts";
import { PageHeader } from "../../ui/primitives/PageHeader.tsx";
import { FilterBar } from "../../ui/primitives/Field.tsx";

export function CrmCustomerDirectoryPanel({ client, canCreate, canDeactivate, canExport, canImport, onImport, onCreateCustomer, onSelectCustomer }: {
  client: ExportDocManagerApiClient;
  canCreate: boolean;
  canDeactivate: boolean;
  canExport: boolean;
  canImport: boolean;
  onImport: () => void;
  onCreateCustomer: () => void;
  onSelectCustomer: (customer: ApiCrmCustomerDto) => void;
}) {
  const { keywordInput: inputKeyword, setKeywordInput: setInputKeyword, keyword, setKeyword, status, setStatus, pageNumber, setPageNumber, pageSize, setPageSize } = useDirectoryLocation("customer");
  const [feedback, setFeedback] = useState<OperationFeedbackState | null>(null);
  const [selected, setSelected] = useState(() => new Map<number, number>());
  const batchOwner = useMemo(() => ({}), [client, canDeactivate]);
  const exportOwner = useMemo(() => ({}), [client, canExport, keyword, status]);
  useEffect(() => { setSelected(new Map()); setFeedback(null); }, [batchOwner]);

  const pageQuery = usePagedDirectoryQuery(
    queryKeys.crmCustomers(keyword, status, pageNumber, pageSize),
    (signal) => client.queryCrmCustomers({ keyword, status, pageNumber, pageSize }, { signal }),
  );
  const page = pageQuery.data ?? null;

  function search(event: FormEvent) {
    event.preventDefault();
    setKeyword(inputKeyword.trim());
    setPageNumber(1);
  }

  const rows = page?.items ?? [];
  function select(items: ApiCrmCustomerDto[], checked: boolean) {
    const next = new Map(selected);
    for (const item of items) {
      if (!checked) next.delete(item.id);
      else if (!next.has(item.id)) next.set(item.id, item.versionNumber);
    }
    if (next.size > 500) return setFeedback(warningFeedback("每批最多选择 500 家客户，请分批提交。"));
    setSelected(next);
  }

  const reportError = (error: unknown) => setFeedback(errorFeedback(readApiError(error)));
  const batch = useScopedMutation("crm-batch-status", batchOwner, {
    mutationFn: (status: string, signal) => client.updateCrmCustomerBatchStatus({ body: {
      status, targets: Array.from(selected, ([id, expectedVersion]) => ({ id, expectedVersion })),
    } }, { signal }),
    onSuccess: ({ affectedCount, unchangedCount, skippedCount, status }) => {
      setSelected(new Map());
      const result = `已更新 ${affectedCount} 家为“${status}”，未变化 ${unchangedCount} 家。`;
      setFeedback(skippedCount ? warningFeedback(`${result}另有 ${skippedCount} 家不存在或不在操作范围内。`) : successFeedback(result));
    },
    refreshKeys: () => crmCustomerViews,
    onError: error => {
      if (isConcurrencyConflict(error)) {
        setSelected(new Map());
        void pageQuery.refetch();
      }
      reportError(error);
    },
  });
  const download = useScopedMutation("crm-directory-export", exportOwner, {
    mutationFn: (_: void, signal) => client.exportCrmCustomers({ keyword, status }, { signal }),
    onSuccess: blob => {
      downloadBlob(blob, `crm-customers-${currentLocalDateInputValue()}.xlsx`);
      setFeedback(successFeedback("CRM 客户与主要联系人 Excel 已生成。"));
    },
    onError: reportError,
  });

  return <section className="form-section">
    <PageHeader title="客户目录" description="查找销售客户，打开资料后维护联系人与跟进。" count={page?.totalCount} unit="家" actions={<>
      {canImport && <button className="secondary-button" type="button" onClick={onImport}>导入客户</button>}
      {canExport && <button className="secondary-button" type="button" disabled={download.isPending || batch.isPending} onClick={() => download.mutate()}>导出当前筛选</button>}
      {canCreate && <button className="primary-button" type="button" onClick={onCreateCustomer}>新建客户</button>}
    </>} selection={canDeactivate && selected.size > 0 ? <>
      <strong>已选 {selected.size} 家客户</strong>
      <select aria-label="批量客户状态" defaultValue="" disabled={batch.isPending} onChange={(event) => { if (event.target.value) batch.mutate(event.target.value); event.target.value = ""; }}>
        <option value="">批量修改状态...</option><option>潜在客户</option><option>跟进中</option><option>已成交</option><option>暂停</option><option>已流失</option>
      </select>
      <button className="secondary-button" type="button" disabled={batch.isPending} onClick={() => setSelected(new Map())}>取消选择</button>
    </> : undefined}>
    <FilterBar className="list-workspace-filters" label="筛选客户目录" onSubmit={search}>
      <input aria-label="搜索客户目录" value={inputKeyword} onChange={(event) => setInputKeyword(event.target.value)} placeholder="搜索名称、国家、网站、来源或备注" />
      <select aria-label="客户状态" value={status} onChange={(event) => { setStatus(event.target.value); setPageNumber(1); }}>
        <option value="">全部状态</option><option>潜在客户</option><option>跟进中</option><option>已成交</option><option>暂停</option><option>已流失</option>
      </select>
      <button className="secondary-button" type="submit">搜索</button>
    </FilterBar>
    </PageHeader>
    <OperationFeedback feedback={feedback} />
    {pageQuery.isError ? <OperationFeedback feedback={errorFeedback(readApiError(pageQuery.error))} /> : null}
    <ResponsiveTableFrame label="CRM 客户目录" mobileLayout="scroll" busy={pageQuery.isFetching || batch.isPending}>
      <table className="data-table responsive-data-table"><thead><tr>
        {canDeactivate && <th><input type="checkbox" aria-label="选择本页 CRM 客户" disabled={!rows.length || batch.isPending || pageQuery.isFetching}
          checked={rows.length > 0 && rows.every(item => selected.has(item.id))} onChange={event => select(rows, event.target.checked)} /></th>}
        <th>客户</th><th data-table-priority="secondary">国家/地区</th><th>状态</th><th data-table-priority="secondary">来源</th><th />
      </tr></thead>
      <tbody>{rows.map(item => <tr key={item.id}>
        {canDeactivate && <td><input type="checkbox" aria-label={`选择客户 ${item.name}`} disabled={batch.isPending || pageQuery.isFetching}
          checked={selected.has(item.id)} onChange={event => select([item], event.target.checked)} /></td>}
        <td><TablePrimaryText value={item.name} /></td><td data-table-priority="secondary">{item.countryRegion || "-"}</td>
        <td><BusinessStatusBadge value={item.status} /></td><td data-table-priority="secondary">{item.source || "-"}</td>
        <td><button className="secondary-button" type="button" disabled={batch.isPending} onClick={() => onSelectCustomer(item)}>打开</button></td>
      </tr>)}
        {!pageQuery.isFetching && !pageQuery.isError && !page?.items.length ? <tr><td className="empty-cell" colSpan={canDeactivate ? 6 : 5}><div className="empty-cell-content"><strong>暂无销售客户</strong><span>{canCreate ? "先建立客户和主要联系人，之后即可记录跟进与商机。" : "当前没有可查看的销售客户。"}</span>{canCreate ? <button className="secondary-button" type="button" onClick={onCreateCustomer}>建立第一位客户</button> : null}</div></td></tr> : null}
      </tbody>
    </table></ResponsiveTableFrame>
    <Pagination pageNumber={pageNumber} totalPages={page?.totalPages ?? 1} totalCount={page?.totalCount ?? 0} pageSize={pageSize} pageSizeOptions={[20,30,50,100]} isBusy={pageQuery.isFetching} onPageChange={setPageNumber} onPageSizeChange={(value) => { setPageSize(value); setPageNumber(1); }} />
  </section>;
}
