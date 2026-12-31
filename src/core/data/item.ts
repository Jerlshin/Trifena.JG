import type { PermissionScope } from '@core/plugins/types';
import type { BaseDocument } from '@shared/schemas/base';
import { base } from './documents';

export interface Item<T> extends BaseDocument {
  author: string;
  shared: boolean;
  summarized?: boolean;
  cap: PermissionScope;
  payload: T;
}
export function makeItem<T>(
  author: string,
  payload: T,
  shared = false,
  cap: PermissionScope = 'full_edit',
): Item<T> {
  return { ...base(), author, payload, shared, cap };
}
