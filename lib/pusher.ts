import { triggerPusherEdge } from './pusherEdge';
export function sendRefreshSignal(target: 'admin' | 'qr') {
    return triggerPusherEdge(target + '-channel', target === 'admin' ? 'refresh-admin' : 'update-table', {});
}
