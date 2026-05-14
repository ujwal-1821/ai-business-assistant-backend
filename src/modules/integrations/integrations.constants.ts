// Queue name for background integration syncs.
// Keeping it in a constants file breaks any potential circular imports.
export const INTEGRATION_SYNC_QUEUE = 'integration-sync';

export const SYNC_JOB = {
  PRODUCTS: 'sync-products',
  ORDERS: 'sync-orders',
  CUSTOMERS: 'sync-customers',
  ALL: 'sync-all',
} as const;
