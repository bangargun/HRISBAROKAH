import { apiFetch } from './api';

/** on: aktif; off: bisa diaktifkan; denied: ditolak di browser; install: iPhone, pasang dulu ke layar utama; none: tidak didukung. */
export type PushState = 'on' | 'off' | 'denied' | 'install' | 'none';

const SW = '/admin-sw.js';

const save = (sub: PushSubscription) => {
  const { endpoint, keys } = sub.toJSON();
  return apiFetch('/me/push', { method: 'POST', body: JSON.stringify({ endpoint, ...keys }) });
};

const current = async () => (await navigator.serviceWorker.getRegistration('/'))?.pushManager.getSubscription();

export async function pushState(): Promise<PushState> {
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
    return /iPhone|iPad/.test(navigator.userAgent) ? 'install' : 'none';
  }
  if (Notification.permission === 'denied') return 'denied';
  const sub = await current();
  if (!sub || Notification.permission !== 'granted') return 'off';
  // Akun yang masuk bisa sudah berganti sejak diaktifkan
  await save(sub);
  return 'on';
}

export async function enablePush(): Promise<PushState> {
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') return permission === 'denied' ? 'denied' : 'off';
  await navigator.serviceWorker.register(SW, { scope: '/' });
  const { publicKey } = await apiFetch<{ publicKey: string }>('/me/push');
  const reg = await navigator.serviceWorker.ready;
  await save(await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: publicKey }));
  return 'on';
}

export async function disablePush(): Promise<void> {
  if (!('serviceWorker' in navigator)) return;
  const sub = await current();
  if (!sub) return;
  await apiFetch('/me/push', { method: 'DELETE', body: JSON.stringify({ endpoint: sub.endpoint }), signal: AbortSignal.timeout(3000) }).catch(() => undefined);
  await sub.unsubscribe();
}
