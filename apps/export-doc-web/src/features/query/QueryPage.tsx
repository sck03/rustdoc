import { EditableComboField } from "../../ui/FormFields.tsx";
import { Field, FilterBar } from "../../ui/primitives/Field.tsx";
import { ListWorkspace } from "../../ui/layout/Workspaces.tsx";
import { FocusEvent, FormEvent, KeyboardEvent, useEffect, useRef, useState } from "react";
import "../../styles/audit-query.css";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Download, FolderOpen, RefreshCw, Search } from "lucide-react";
import { useNavigate } from "react-router";
import { ApiCustomerDto, ApiExporterDto, ApiQueryInvoiceRowDto, ExportDocManagerApiClient } from "../../api/index.ts";
import { useModulePermission } from "../../app/PermissionAccessContext.tsx";
import { useWorkspaceDeviceMode } from "../../app/workspaceDevice.ts";
import { queryKeys } from "../../api/queryKeys.ts";
import { isDesktopBridgeAvailable } from "../../desktop/desktopBridge.ts";
import { DesktopIconButton, renderOpenPathAction } from "../../ui/DesktopPathActions.tsx";
import { readStoredJson, writeStoredJson } from "../../ui/browserStorage.ts";
import { handleEnterAsTabFormKeyDown } from "../../ui/formKeyboard.ts";
import { isComposingKey } from "../../ui/keyboardEvent.ts";
import { Pagination } from "../../ui/primitives/Pagination.tsx";
import { useServerPageNumber } from "../../ui/useServerPageNumber.ts";
import { ResponsiveTableFrame } from "../../ui/ResponsiveTable.tsx";
import { RemoteSelectField } from "../../ui/RemoteSelectField.tsx";
import { partyLabel } from "../master-data/partyRecords.ts";
import { InlineNotice } from "../../ui/PageState.tsx";
import { formatAmount, formatPlainNumber, readApiError } from "../../ui/formUtils.ts";
import { ViewJobButton } from "../jobs/ViewJobButton.tsx";
import { readDefaultExportDirectory } from "../settings/settingsPaths.ts";
import { useQueryExport } from "./useQueryExport.ts";
import {
  createDefaultQueryFilters,
  normalizeQueryFilters,
  normalizeQueryPageSize,
  queryPageSizeOptions,
  readStoredQueryFilters,
  toApiQueryFilters,
  type QueryFilters,
} from "./queryModel.ts";

const queryViewStateStorageKey = "exportDocManager.queryViewState.v1";
const invoiceTypeOptions = ["", "实际数据", "报关数据"];
const transportModeOptions = ["BY SEA", "BY AIR", "BY TRAIN", "BY DHL", "BY FedEx"];

export function QueryPage({ businessDate, client }: { businessDate: string; client: ExportDocManagerApiClient }) {
  const queryPermission = useModulePermission("document.query");
  const navigate = useNavigate();
  const keywordInputRef = useRef<HTMLInputElement | null>(null);
  const isDesktop = isDesktopBridgeAvailable();
  const workspaceDeviceMode = useWorkspaceDeviceMode();
  const [initialViewState] = useState(() => loadQueryViewState(businessDate));
  const [filters, setFilters] = useState<QueryFilters>(() => initialViewState.filters);
  const [committedFilters, setCommittedFilters] = useState<QueryFilters>(() => initialViewState.filters);
  const [pageNumber, setPageNumber] = useState(1);
  const [pageSize, setPageSize] = useState(() => initialViewState.pageSize);
  const [isAdvancedFilterOpen, setIsAdvancedFilterOpen] = useState(false);

  const selectedCustomerId = Number(filters.customerId);
  const selectedCustomerQuery = useQuery({
    queryKey: queryKeys.masterDataRecord("customers", String(selectedCustomerId)),
    queryFn: ({ signal }) => client.getCustomer({ id: selectedCustomerId }, { signal }),
    enabled: Number.isInteger(selectedCustomerId) && selectedCustomerId > 0,
    staleTime: 5 * 60 * 1000,
  });

  const selectedExporterId = Number(filters.exporterId);
  const selectedExporterQuery = useQuery({
    queryKey: queryKeys.masterDataRecord("exporters", String(selectedExporterId)),
    queryFn: ({ signal }) => client.getExporter({ id: selectedExporterId }, { signal }),
    enabled: Number.isInteger(selectedExporterId) && selectedExporterId > 0,
    staleTime: 5 * 60 * 1000,
  });

  const settingsQuery = useQuery({
    queryKey: queryKeys.settings(),
    queryFn: ({ signal }) => client.getSettings({ signal }),
    staleTime: 5 * 60 * 1000,
  });

  const invoiceQuery = useQuery({
    queryKey: queryKeys.queryInvoices(pageNumber, pageSize, committedFilters),
    queryFn: ({ signal }) =>
      client.listQueriedInvoices({
        ...toApiQueryFilters(committedFilters),
        pageNumber,
        pageSize,
      }, { signal }),
    placeholderData: keepPreviousData,
  });

  useServerPageNumber(invoiceQuery, pageNumber, setPageNumber);
  const { exportPath, setExportPath, actionMessage, setActionMessage, lastCreatedJobId,
    canExport, isActionBusy, reset: resetExport, handleSelectExportPath, handleExport,
  } = useQueryExport(client, committedFilters, queryPermission.canOperate, readDefaultExportDirectory(settingsQuery.data?.settings));

  useEffect(() => {
    saveQueryViewState(committedFilters, pageSize);
  }, [committedFilters, pageSize]);

  useEffect(() => {
    function handlePageKeyDown(event: globalThis.KeyboardEvent) {
      if (event.defaultPrevented || isComposingKey(event)) return;
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "f") {
        event.preventDefault();
        keywordInputRef.current?.focus();
        keywordInputRef.current?.select();
        return;
      }

      if (event.key === "F5") {
        event.preventDefault();
        setActionMessage(null);
        void invoiceQuery.refetch();
      }
    }

    window.addEventListener("keydown", handlePageKeyDown);
    return () => window.removeEventListener("keydown", handlePageKeyDown);
  }, [invoiceQuery]);

  const page = invoiceQuery.data ?? null;
  const rows = page?.items ?? [];
  const isBusy = invoiceQuery.isFetching;
  const message = invoiceQuery.isError ? readApiError(invoiceQuery.error) : null;
  const advancedFilterCount = [
    filters.customerId !== "0",
    filters.exporterId !== "0",
    Boolean(filters.invoiceType),
    Boolean(filters.transportMode.trim()),
    Boolean(filters.contractNo.trim()),
    Boolean(filters.styleNo.trim()),
    Boolean(filters.styleName.trim()),
  ].filter(Boolean).length;
  const showAdvancedFilters = workspaceDeviceMode === "desktop" || isAdvancedFilterOpen;


  function updateFilter(key: keyof QueryFilters, value: string) {
    setFilters((current) => ({ ...current, [key]: value }));
  }

  function runSearch() {
    setCommittedFilters(normalizeQueryFilters(filters));
    resetExport();
    setPageNumber(1);
  }

  function handleSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    runSearch();
  }

  function handleQueryFormKeyDown(event: KeyboardEvent<HTMLFormElement>) {
    if (event.defaultPrevented || isComposingKey(event.nativeEvent)) return;
    const shouldSearch =
      event.key === "Enter" &&
      !event.ctrlKey &&
      !event.metaKey &&
      !event.altKey &&
      event.target instanceof HTMLElement &&
      event.target.getAttribute("data-query-filter") === "keyword";

    handleEnterAsTabFormKeyDown(event);

    if (shouldSearch) {
      runSearch();
    }
  }

  function handleTextInputFocus(event: FocusEvent<HTMLInputElement>) {
    if (event.currentTarget.type !== "date") {
      event.currentTarget.select();
    }
  }

  function handlePageSizeChange(value: number) {
    setPageSize(normalizeQueryPageSize(value));
    setActionMessage(null);
    setPageNumber(1);
  }

  return (
    <ListWorkspace className="query-surface" aria-label="单据查询">
      <FilterBar label="单据查询筛选" className="toolbar query-toolbar" onSubmit={handleSearch} onKeyDown={handleQueryFormKeyDown}>
        <div className="query-filter-stack">
          <span className="query-filter-section-label">常用条件</span>
          <div className="query-filter-grid query-common-filter-grid">
            <div className="query-date-range" role="group" aria-label="船期范围">
              <Field label="船期从" className="query-filter-field query-date-filter">
                <input
                  type="date"
                  data-query-filter="startDate"
                  value={filters.startDate}
                  onChange={(event) => updateFilter("startDate", event.target.value)}
                />
              </Field>
              <Field label="船期至" className="query-filter-field query-date-filter">
                <input
                  type="date"
                  data-query-filter="endDate"
                  value={filters.endDate}
                  onChange={(event) => updateFilter("endDate", event.target.value)}
                />
              </Field>
            </div>
            <Field label="关键字" className="query-filter-field query-keyword-filter">
              <input
                ref={keywordInputRef}
                data-query-filter="keyword"
                value={filters.keyword}
                placeholder="发票号、合同号、客户等"
                onFocus={handleTextInputFocus}
                onChange={(event) => updateFilter("keyword", event.target.value)}
              />
            </Field>
          </div>
          <details
            className="query-advanced-filters"
            open={showAdvancedFilters}
            onToggle={(event) => {
              if (workspaceDeviceMode !== "desktop") {
                setIsAdvancedFilterOpen(event.currentTarget.open);
              }
            }}
          >
            <summary className="query-advanced-filter-summary">
              <span>高级筛选</span>
              <small>{advancedFilterCount > 0 ? `已设置 ${advancedFilterCount} 项` : "往来单位、单据及商品"}</small>
            </summary>
            <div className="query-filter-grid query-advanced-filter-grid">
              <RemoteSelectField<ApiCustomerDto>
                className="query-filter-field query-party-filter query-customer-filter"
                label="客户"
                value={filters.customerId === "0" ? "" : filters.customerId}
                selectedOption={selectedCustomerQuery.data}
                selectedLabel={selectedCustomerQuery.data?.displayName || `客户 #${filters.customerId}`}
                emptyLabel="全部"
                searchPlaceholder="搜索客户"
                queryKey={["master-data", "customers", "lookup"]}
                loadOptions={async (keyword, signal) => (await client.listCustomersPage({
                  keyword: keyword || undefined,
                  pageNumber: 1,
                  pageSize: 50,
                }, { signal })).items}
                getValue={(customer) => String(customer.id)}
                getLabel={partyLabel}
                dataQueryFilter="customerId"
                onChange={(customer) => updateFilter("customerId", customer ? String(customer.id) : "0")}
              />
              <RemoteSelectField<ApiExporterDto>
                className="query-filter-field query-party-filter query-exporter-filter"
                label="出口商"
                value={filters.exporterId === "0" ? "" : filters.exporterId}
                selectedOption={selectedExporterQuery.data}
                selectedLabel={selectedExporterQuery.data?.exporterNameEN || selectedExporterQuery.data?.exporterNameCN || `出口商 #${filters.exporterId}`}
                emptyLabel="全部"
                searchPlaceholder="搜索出口商"
                queryKey={["master-data", "exporters", "lookup"]}
                loadOptions={async (keyword, signal) => (await client.listExportersPage({
                  keyword: keyword || undefined,
                  pageNumber: 1,
                  pageSize: 50,
                }, { signal })).items}
                getValue={(exporter) => String(exporter.id)}
                getLabel={partyLabel}
                dataQueryFilter="exporterId"
                onChange={(exporter) => updateFilter("exporterId", exporter ? String(exporter.id) : "0")}
              />
              <Field label="业务类型" className="query-filter-field query-type-filter">
                <select
                  data-query-filter="invoiceType"
                  value={filters.invoiceType}
                  onChange={(event) => updateFilter("invoiceType", event.target.value)}
                >
                  <option value="">全部</option>
                  {invoiceTypeOptions.filter(Boolean).map((value) => (
                    <option key={value} value={value}>{value}</option>
                  ))}
                </select>
              </Field>
              <EditableComboField label="运输方式" className="query-filter-field query-transport-filter"
                options={transportModeOptions} value={filters.transportMode} placeholder="全部"
                onChange={value => updateFilter("transportMode", value)} />
              {([["contractNo", "合同号"], ["styleNo", "款号"], ["styleName", "英文品名"]] as const).map(([key, label]) => (
                <Field key={key} label={label} className="query-filter-field">
                  <input data-query-filter={key} maxLength={250} value={filters[key]} onChange={event => updateFilter(key, event.target.value)} />
                </Field>
              ))}
            </div>
          </details>
        </div>
        <div className="toolbar-actions query-toolbar-actions">
          <button className="icon-button" type="button" title="刷新" aria-label="刷新" disabled={isBusy} onClick={() => void invoiceQuery.refetch()}>
            <RefreshCw size={18} aria-hidden="true" />
          </button>
          <button className="icon-button solid" type="submit" title="查询" aria-label="查询" disabled={isBusy}>
            <Search size={18} aria-hidden="true" />
          </button>
        </div>
      </FilterBar>

      {queryPermission.canOperate ? <details className="form-section query-export-panel" aria-label="查询结果导出">
        <summary className="query-export-summary">
          <span>导出查询结果</span>
          <small>{page ? `${page.totalCount} 条当前结果` : "等待查询"}</small>
        </summary>
        <div className="query-export-grid">
          {isDesktop ? <Field label="输出路径" className="query-export-path-filter">
            <input
              value={exportPath}
              placeholder="QueryResults.xlsx"
              disabled={isActionBusy}
              onChange={(event) => setExportPath(event.target.value)}
            />
          </Field> : <div className="field-help">文件将保存到浏览器默认下载目录。</div>}
          <div className="query-inline-actions">
            {isDesktop ? (
              <DesktopIconButton title="选择 Excel 保存位置" disabled={isActionBusy} onClick={handleSelectExportPath}>
                <FolderOpen size={16} aria-hidden="true" />
              </DesktopIconButton>
            ) : null}
            {isDesktop ? renderOpenPathAction(exportPath, "打开导出文件", (text) => setActionMessage({ kind: "error", text })) : null}
            <button className="icon-button solid" type="button" title="导出 Excel" aria-label="导出 Excel" disabled={!canExport} onClick={handleExport}>
              <Download size={18} aria-hidden="true" />
            </button>
          </div>
        </div>
      </details> : null}

      {message ? <InlineNotice tone="error" title="查询未完成">{message}</InlineNotice> : null}
      {selectedCustomerQuery.isError ? <InlineNotice tone="warning" title="当前客户资料未加载">{readApiError(selectedCustomerQuery.error)}</InlineNotice> : null}
      {selectedExporterQuery.isError ? <InlineNotice tone="warning" title="当前出口商资料未加载">{readApiError(selectedExporterQuery.error)}</InlineNotice> : null}
      {actionMessage ? (
        <InlineNotice
          tone={actionMessage.kind === "success" ? "success" : "error"}
          action={<ViewJobButton jobId={lastCreatedJobId} />}
        >
          {actionMessage.text}
        </InlineNotice>
      ) : null}

      <QueryResultTable data={rows} isBusy={isBusy} onOpen={(invoiceId) => navigate(`/invoices/${invoiceId}`)} />

      <Pagination
        pageNumber={page?.pageNumber ?? pageNumber}
        totalPages={page?.totalPages ?? 1}
        totalCount={page?.totalCount ?? 0}
        pageSize={pageSize}
        pageSizeOptions={queryPageSizeOptions}
        isBusy={isBusy}
        onPageChange={setPageNumber}
        onPageSizeChange={handlePageSizeChange}
      />
    </ListWorkspace>
  );
}

function QueryResultTable({
  data,
  isBusy,
  onOpen,
}: {
  data: ApiQueryInvoiceRowDto[];
  isBusy: boolean;
  onOpen: (invoiceId: number) => void;
}) {
  function handleRowKeyDown(event: KeyboardEvent<HTMLTableRowElement>, invoiceId: number) {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      onOpen(invoiceId);
    }
  }

  return (
    <ResponsiveTableFrame label="发票综合查询结果" className="query-table-frame" busy={isBusy} mobileLayout="scroll">
      <table className="query-table">
        <thead>
          <tr>
            <th>发票号</th>
            <th>发票日期</th>
            <th>合同号</th>
            <th>客户</th>
            <th>出口商</th>
            <th>目的国</th>
            <th>贸易条款</th>
            <th>船期/航期</th>
            <th>运输方式</th>
            <th className="amount-cell">箱数</th>
            <th className="amount-cell">数量</th>
            <th className="amount-cell">金额</th>
            <th>类型</th>
          </tr>
        </thead>
        <tbody>
          {data.length === 0 ? (
            <tr>
              <td colSpan={13} className="empty-cell">
                {isBusy ? "加载中" : "暂无查询结果"}
              </td>
            </tr>
          ) : (
            data.map((row) => (
              <tr
                className="clickable-row"
                key={row.id}
                tabIndex={0}
                onClick={() => onOpen(row.id)}
                onKeyDown={(event) => handleRowKeyDown(event, row.id)}
              >
                <td className="strong-cell">{row.invoiceNo || "-"}</td>
                <td>{row.invoiceDate || "-"}</td>
                <td>{row.contractNo || "-"}</td>
                <td>{row.customerName || "-"}</td>
                <td>{row.exporterName || "-"}</td>
                <td>{row.destinationCountry || "-"}</td>
                <td>{row.tradeTerms || "-"}</td>
                <td>{row.shipmentDate || "-"}</td>
                <td>{row.transportMode || "-"}</td>
                <td className="amount-cell">{formatPlainNumber(row.totalCartons)}</td>
                <td className="amount-cell">{formatPlainNumber(row.totalQuantity)}</td>
                <td className="amount-cell">{formatAmount(row.totalAmount, row.currency)}</td>
                <td>
                  <span className="status-pill">{row.type || "-"}</span>
                </td>
              </tr>
            ))
          )}
        </tbody>
      </table>
    </ResponsiveTableFrame>
  );
}

function loadQueryViewState(businessDate: string): { filters: QueryFilters; pageSize: number } {
  const defaults = createDefaultQueryFilters(businessDate);
  const parsed = readStoredJson<{ filters?: unknown; pageSize?: unknown }>(queryViewStateStorageKey);
  return {
    filters: readStoredQueryFilters(parsed?.filters, defaults),
    pageSize: normalizeQueryPageSize(parsed?.pageSize),
  };
}

function saveQueryViewState(filters: QueryFilters, pageSize: number) {
  writeStoredJson(queryViewStateStorageKey, {
    filters: normalizeQueryFilters(filters),
    pageSize: normalizeQueryPageSize(pageSize),
  });
}
