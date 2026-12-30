import type { BaseDocument } from '@shared/schemas/base';
import { base, type Change, change } from './documents';

export interface AuditRecord extends BaseDocument {
  actor: string;
  action: string;
  target: string;
  detail: string;
}
/** Newest first when sorted by identifier, so the latest page needs no extra index. */
export function auditId(now = Date.now()) {
  return `${9_999_999_999_999 - now}_${crypto.randomUUID().slice(0, 8)}`;
}
export function audited(
  root: string,
  actor: string,
  action: string,
  target: string,
  detail = '',
): Change {
  const record: AuditRecord = {
    ...base(auditId()),
    actor,
    action,
    target,
    detail: detail.slice(0, 300),
  };
  return change(`${root}/auditLogs`, record);
}
