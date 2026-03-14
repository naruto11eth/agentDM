import { useSyncExternalStore } from 'react';
import { wsManager } from '../websocket';
import type { ConnectionStatus } from '../types';

export function useConnectionStatus(): ConnectionStatus {
  return useSyncExternalStore(wsManager.subscribe, wsManager.getSnapshot);
}
