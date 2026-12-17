import type { ApiCustomerDto, ApiExporterDto } from "../../api/index.ts";
import type { MasterDataEntityConfig, MasterDataRecord } from "./masterDataTypes.ts";

export function partyLabel(party: ApiCustomerDto | ApiExporterDto) {
  const customer = "customerNameEN" in party;
  const name = customer ? party.customerNameEN || party.displayName : party.exporterNameEN || party.exporterNameCN;
  const details = customer ? [party.email, party.notifyPartyName, party.taxId] : [party.exporterNameCN !== name ? party.exporterNameCN : undefined, party.addressCN, party.bankName,
    party.bankAccount && `尾号 ${party.bankAccount.slice(-4)}`];
  return [name, party.contactPerson, party.phone, party.addressEN, ...details, `#${party.id}`]
    .filter(Boolean).join(" · ");
}

export function isParty(key: string) {
  return key === "customers" || key === "exporters";
}

export function newPartyDraft(config: MasterDataEntityConfig, source?: MasterDataRecord) {
  const draft = config.emptyRecord();
  if (source && isParty(config.key)) {
    for (const { fields } of config.sections) {
      for (const { name, pathPicker } of fields) {
        if (!pathPicker && typeof source[name] === "string") draft[name] = source[name];
      }
    }
  }
  return draft;
}
