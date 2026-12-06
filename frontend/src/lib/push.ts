import api from './api';

const urlBase64ToUint8Array = (base64: string) => {
  const padding = '='.repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + padding).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from([...raw].map((c) => c.charCodeAt(0)));
};

export type PushState = 'unsupported' | 'ios-install-required' | 'server-disabled' | 'denied' | 'enabled' | 'disabled';

const isIos = () => /iphone|ipad|ipod/i.test(navigator.userAgent);
const isStandalone = () =>
  window.matchMedia('(display-mode: standalone)').matches || (navigator as any).standalone === true;

export const getPushState = async (): Promise<PushState> => {
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
    return isIos() && !isStandalone() ? 'ios-install-required' : 'unsupported';
  }
  const { data } = await api.get('/push/public-key');
  if (!data.enabled) return 'server-disabled';
  if (Notification.permission === 'denied') return 'denied';
  const reg = await navigator.serviceWorker.getRegistration();
  const sub = await reg?.pushManager.getSubscription();
  return sub ? 'enabled' : 'disabled';
};

export const enablePush = async () => {
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') throw new Error('Permissão para notificações recusada.');
  const { data } = await api.get('/push/public-key');
  if (!data.enabled || !data.publicKey) throw new Error('As notificações não estão configuradas no servidor.');
  const reg = await navigator.serviceWorker.ready;
  const sub =
    (await reg.pushManager.getSubscription()) ||
    (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(data.publicKey) }));
  await api.post('/push/subscribe', sub.toJSON());
  await api.post('/push/test');
};

export const disablePush = async () => {
  const reg = await navigator.serviceWorker.getRegistration();
  const sub = await reg?.pushManager.getSubscription();
  if (sub) {
    await api.post('/push/unsubscribe', { endpoint: sub.endpoint }).catch(() => undefined);
    await sub.unsubscribe();
  }
};

/** Ao terminar sessão, remove a subscrição deste dispositivo (não queremos notificações para outra pessoa). */
export const unsubscribeOnLogout = async () => {
  try {
    await disablePush();
  } catch {
    /* ignorar */
  }
};
