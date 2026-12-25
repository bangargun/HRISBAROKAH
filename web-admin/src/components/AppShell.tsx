'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { BellRing, ChevronDown, ChevronRight, LogOut, Menu, UserRound, X } from 'lucide-react';
import { clearSession, getSessionUser, type SessionUser } from '@/lib/auth';
import { findMenu, LIMITED_MENUS, MENU_MODULES, NAV_ITEMS, ROLE_LABEL, SETTINGS, SETTINGS_ITEMS, visibleTabs, type NavItem } from '@/lib/navigation';
import AccountDialog from '@/components/AccountDialog';
import Dialog from '@/components/Dialog';
import LateCrewList from '@/components/LateCrewList';
import { apiFetch } from '@/lib/api';
import { LateCrewContext, useLateCrewStore } from '@/lib/lateCrew';
import { disablePush } from '@/lib/push';

interface Props {
  /** Id menu dan tab yang sedang aktif (lihat NAV_ITEMS). */
  activeId: string;
  activeTab: string;
  /** Dipanggil saat tab di halaman ini dipilih; menu milik halaman lain dibuka lewat tautan. */
  onSelect: (menu: string, tab: string) => void;
  /** Angka kecil di samping menu, misalnya jumlah pengajuan yang menunggu. */
  counts?: Partial<Record<string, number>>;
  headerActions?: React.ReactNode;
  children: React.ReactNode;
}

function initials(name: string) {
  // Ambil huruf pertama dari dua kata pertama yang diawali huruf, abaikan tanda baca
  return name
    .split(/\s+/)
    .map((w) => w.match(/[A-Za-zÀ-ÿ]/)?.[0])
    .filter(Boolean)
    .slice(0, 2)
    .join('')
    .toUpperCase();
}

/** Menu turun di pita atas; menutup saat dipilih, klik di luar, atau Escape. */
function Dropdown({ trigger, label, className, align = 'left', children }: { trigger: React.ReactNode; label?: string; className: string; align?: 'left' | 'right'; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setOpen(false);
      ref.current?.querySelector('button')?.focus();
    };
    window.addEventListener('pointerdown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerdown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);
  return (
    <div ref={ref} className="relative">
      <button type="button" aria-expanded={open} aria-label={label} title={label} onClick={() => setOpen(!open)} className={className}>{trigger}</button>
      {open && (
        <div onClick={() => setOpen(false)} className={`absolute top-full z-50 mt-2 min-w-[13rem] rounded-xl bg-ink-800 p-1.5 shadow-xl ${align === 'right' ? 'right-0' : 'left-0'}`}>
          {children}
        </div>
      )}
    </div>
  );
}

export default function AppShell({ activeId, activeTab, onSelect, counts, headerActions, children }: Props) {
  const router = useRouter();
  const [drawerOpen, setDrawerOpen] = useState(false);
  // Sesi dibaca setelah mount agar render server dan klien sama
  const [user, setUser] = useState<SessionUser | null>(null);

  const [accountOpen, setAccountOpen] = useState(false);

  useEffect(() => setUser(getSessionUser()), []);
  // Fitur yang dicabut Super Admin untuk peran ini (Hak Akses → Matriks Peran)
  const [hidden, setHidden] = useState<string[]>([]);
  const [denied, setDenied] = useState<string[]>([]);
  useEffect(() => {
    if (!user || user.role === 'SUPER_ADMIN') return;
    apiFetch<{ hidden: string[]; denied: string[] }>('/access/me')
      .then((r) => { setHidden(r.hidden); setDenied(r.denied); })
      .catch(() => { setHidden([]); setDenied([]); });
  }, [user]);

  useEffect(() => {
    if (!drawerOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setDrawerOpen(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [drawerOpen]);

  // Sama dengan @Roles di live-attendance.controller.ts: semua peran web admin selain Keuangan
  const late = useLateCrewStore(!!user && user.role !== 'FINANCE_ADMIN' && !hidden.includes('live-attendance'));
  const [lateOpen, setLateOpen] = useState(false);
  useEffect(() => {
    // Dibuka dari pemberitahuan (public/admin-sw.js)
    if (window.location.hash === '#hubungi') {
      setLateOpen(true);
      window.history.replaceState(null, '', '/');
    }
    if (!('serviceWorker' in navigator)) return;
    const onMessage = (e: MessageEvent) => e.data?.type === 'open-late-crew' && setLateOpen(true);
    navigator.serviceWorker.addEventListener('message', onMessage);
    return () => navigator.serviceWorker.removeEventListener('message', onMessage);
  }, []);

  async function logout() {
    // Nama kru tidak boleh lagi muncul di perangkat yang sudah keluar
    await disablePush().catch(() => undefined);
    clearSession();
    router.replace('/login');
  }

  const displayName = user?.fullName || user?.username || '';

  // Hanya satu menu terbuka; berpindah halaman membuka menu tempat halaman itu berada
  const activeParent = SETTINGS_ITEMS.some((i) => i.id === activeId) ? SETTINGS.id : activeId;
  const [open, setOpen] = useState<string | null>(activeParent);
  useEffect(() => setOpen(activeParent), [activeParent]);
  // Isi menu di bagian bawah laci (Pengaturan) langsung terlihat begitu dibuka
  const navRef = useRef<HTMLElement>(null);
  useEffect(() => {
    navRef.current?.querySelector('[aria-expanded=true]')?.parentElement?.scrollIntoView({ block: 'nearest' });
  }, [open, drawerOpen]);
  // Sub-menu yang aktif terlihat di layar sempit, tempat barisnya digeser
  const tabsRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const nav = tabsRef.current;
    const on = nav?.querySelector<HTMLElement>('[aria-current]');
    if (nav && on) nav.scrollLeft = on.offsetLeft - nav.offsetLeft - 16;
  }, [activeId, activeTab]);

  const tabsOf = (item: NavItem) => visibleTabs(item.id, user?.role, [...hidden, ...denied]);
  const only = user ? LIMITED_MENUS[user.role] : undefined;
  const allowed = (item: NavItem) =>
    (!only || !!only[item.id]) && !MENU_MODULES[item.id]?.every((m) => hidden.includes(m)) && tabsOf(item).length > 0;
  const settings = SETTINGS_ITEMS.filter(allowed);

  type Look = 'top' | 'tab' | 'row';
  const linkClass = (look: Look, on: boolean) =>
    look === 'top'
      ? `flex min-h-9 items-center gap-1.5 whitespace-nowrap rounded-lg px-2 text-[13px] font-semibold transition-colors 2xl:px-3 2xl:text-sm ${on ? 'bg-white text-ink-800' : 'text-slate-300 hover:bg-white/10 hover:text-white'}`
      : look === 'tab'
        ? `flex min-h-11 items-center whitespace-nowrap border-b-[3px] text-sm font-semibold transition-colors ${on ? 'border-brand-400 text-white' : 'border-transparent text-slate-300 hover:border-white/40 hover:text-white'}`
        : `flex min-h-11 w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-sm transition-colors ${on ? 'bg-white font-semibold text-ink-800' : 'font-medium text-white hover:bg-white/10'}`;

  /** Satu tujuan: tab di dalam menu, atau menu itu sendiri (membuka tab pertamanya). */
  function renderLink(item: NavItem, tabId: string, content: React.ReactNode, look: Look, active = item.id === activeId && tabId === activeTab) {
    const key = `${item.id}/${tabId}`;
    const props = { 'aria-current': active ? ('page' as const) : undefined, className: linkClass(look, active) };
    // Halaman Master Data terpisah dari halaman utama; di luar halamannya sendiri menu jadi tautan
    if (!!item.href !== !!findMenu(activeId)?.href) {
      return <Link key={key} {...props} href={item.href ? `${item.href}?tab=${tabId}` : `/?menu=${item.id}&tab=${tabId}`}>{content}</Link>;
    }
    return (
      <button key={key} {...props} type="button" onClick={() => { onSelect(item.id, tabId); setDrawerOpen(false); }}>
        {content}
      </button>
    );
  }

  const badge = (id: string) =>
    counts?.[id] ? (
      <span className="rounded-full bg-brand-400 px-1.5 text-xs font-bold leading-5 text-ink" aria-label={`${counts[id]} menunggu`}>{counts[id]}</span>
    ) : null;

  const rowLabel = (item: Pick<NavItem, 'id' | 'label' | 'icon'>) => (
    <>
      <item.icon className="h-4 w-4 shrink-0" aria-hidden />
      <span className="flex-1">{item.label}</span>
      {badge(item.id)}
    </>
  );

  /** Menu di laci (layar di bawah 1280px): sub-menunya dibuka-tutup di tempat. */
  function renderFolder(item: Pick<NavItem, 'id' | 'label' | 'icon'>, children: React.ReactNode) {
    const isOpen = open === item.id;
    return (
      <div key={item.id}>
        <button type="button" onClick={() => setOpen(isOpen ? null : item.id)} aria-expanded={isOpen} className={linkClass('row', false)}>
          {rowLabel(item)}
          <ChevronRight className={`h-4 w-4 shrink-0 text-slate-300 transition-transform ${isOpen ? 'rotate-90' : ''}`} aria-hidden />
        </button>
        {isOpen && <div className="mb-1 ml-5 mt-0.5 space-y-0.5 border-l border-white/25 pl-2">{children}</div>}
      </div>
    );
  }

  const items = NAV_ITEMS.filter(allowed);
  const activeItem = findMenu(activeId);
  const activeTabs = activeItem ? tabsOf(activeItem) : [];
  const tabLabel = activeTabs.length > 1 ? activeTabs.find((t) => t.id === activeTab)?.label : undefined;
  const avatar = <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand-400 text-xs font-bold text-ink">{initials(displayName) || '?'}</span>;

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-canvas">
      {/* Pita atas: menu, lalu baris sub-menu halaman yang sedang dibuka */}
      <header className="pita relative z-40 shrink-0 bg-ink px-4 text-white sm:px-8">
        <div className="flex h-16 items-center gap-3">
          <button
            type="button"
            onClick={() => setDrawerOpen(true)}
            className="-ml-2 flex h-11 w-11 items-center justify-center rounded-lg hover:bg-white/10 xl:hidden"
            aria-label="Buka menu"
          >
            <Menu className="h-5 w-5" aria-hidden />
          </button>
          <Link href="/" className="whitespace-nowrap rounded font-judul text-xl font-bold tracking-tight">Barokah HRIS</Link>
          <nav aria-label="Menu utama" className="ml-3 hidden items-center gap-0.5 xl:flex 2xl:gap-1">
            {items.map((item) => renderLink(item, tabsOf(item)[0].id, <>{item.label}{badge(item.id)}</>, 'top', item.id === activeId))}
            {settings.length > 0 && (
              <Dropdown className={linkClass('top', activeParent === SETTINGS.id)} trigger={<>{SETTINGS.label}<ChevronDown className="h-3.5 w-3.5" aria-hidden /></>}>
                {settings.map((item) => renderLink(item, tabsOf(item)[0].id, rowLabel(item), 'row', item.id === activeId))}
              </Dropdown>
            )}
          </nav>
          <div className="ml-auto flex items-center gap-2">
            {late.crew.length > 0 && (
              <button type="button" onClick={() => setLateOpen(true)} className="flex min-h-11 items-center gap-2 whitespace-nowrap rounded-lg bg-ink-800 px-3 text-sm font-semibold hover:bg-ink-700 sm:min-h-9" title="Kru yang perlu dihubungi">
                <BellRing className="h-4 w-4" aria-hidden />
                <span className="sr-only sm:not-sr-only xl:sr-only 2xl:not-sr-only">Perlu dihubungi</span>
                <span className="rounded-full bg-brand-400 px-1.5 text-xs font-bold leading-5 text-ink">{late.crew.length}</span>
              </button>
            )}
            <Dropdown align="right" label={`Akun ${displayName}`} className="block rounded-full" trigger={avatar}>
              <p className="px-3 pb-2 pt-1.5 text-sm">
                <span className="block font-semibold">{displayName || 'Memuat…'}</span>
                <span className="block text-xs text-slate-300">{user ? ROLE_LABEL[user.role] ?? user.role : ''}</span>
              </p>
              <button type="button" onClick={() => setAccountOpen(true)} className={linkClass('row', false)}><UserRound className="h-4 w-4" aria-hidden /> Akun saya</button>
              <button type="button" onClick={logout} className={linkClass('row', false)}><LogOut className="h-4 w-4" aria-hidden /> Keluar</button>
            </Dropdown>
          </div>
        </div>
        {/* Dasbor tidak punya baris ini: judulnya ada di pita isinya */}
        {activeId === 'hub' ? (
          <h1 className="sr-only">{activeItem?.label}</h1>
        ) : (
          <div className="flex min-h-11 items-center justify-between gap-4 border-t border-ink-800">
            <h1 className={tabLabel ? 'sr-only' : 'font-judul text-base font-bold'}>{tabLabel ? `${activeItem?.label}: ${tabLabel}` : activeItem?.label}</h1>
            {activeTabs.length > 1 && (
              <nav ref={tabsRef} aria-label={`Isi ${activeItem?.label}`} className="flex min-w-0 gap-6 overflow-x-auto [scrollbar-width:none]">
                {activeTabs.map((t) => renderLink(activeItem!, t.id, t.label, 'tab'))}
              </nav>
            )}
            {headerActions && <div className="flex shrink-0 items-center gap-2 py-1.5">{headerActions}</div>}
          </div>
        )}
      </header>

      {drawerOpen && (
        <div className="fixed inset-0 z-50 xl:hidden">
          <div className="absolute inset-0 bg-black/50" onClick={() => setDrawerOpen(false)} aria-hidden />
          <aside className="pita absolute inset-y-0 left-0 flex w-72 max-w-[85vw] flex-col bg-ink text-white" aria-label="Navigasi utama">
            <div className="flex h-16 shrink-0 items-center justify-between border-b border-ink-800 pl-6 pr-3">
              <span className="font-judul text-xl font-bold tracking-tight">Barokah HRIS</span>
              <button autoFocus type="button" onClick={() => setDrawerOpen(false)} className="flex h-11 w-11 items-center justify-center rounded-lg hover:bg-white/10" aria-label="Tutup menu">
                <X className="h-5 w-5" aria-hidden />
              </button>
            </div>
            <nav ref={navRef} aria-label="Menu utama" className="flex-1 space-y-0.5 overflow-y-auto p-3 [color-scheme:dark]">
              {items.map((item) => {
                const tabs = tabsOf(item);
                return tabs.length === 1 ? renderLink(item, tabs[0].id, rowLabel(item), 'row') : renderFolder(item, tabs.map((t) => renderLink(item, t.id, t.label, 'row')));
              })}
              {settings.length > 0 &&
                renderFolder(
                  SETTINGS,
                  settings.map((item) => (
                    <div key={item.id} className="space-y-0.5 pb-1">
                      <p className="px-3 pt-1 text-xs font-semibold text-slate-300">{item.label}</p>
                      {tabsOf(item).map((t) => renderLink(item, t.id, t.label, 'row'))}
                    </div>
                  )),
                )}
            </nav>
            <div className="flex shrink-0 items-center gap-3 border-t border-ink-800 p-3">
              {avatar}
              <button type="button" onClick={() => setAccountOpen(true)} className="min-w-0 flex-1 rounded-lg px-1.5 py-1 text-left hover:bg-white/10">
                <span className="block truncate text-sm font-semibold">{displayName || 'Memuat…'}</span>
                <span className="block truncate text-xs text-slate-300">{user ? `${ROLE_LABEL[user.role] ?? user.role}, akun saya` : ''}</span>
              </button>
              <button type="button" onClick={logout} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg hover:bg-white/10" aria-label="Keluar" title="Keluar">
                <LogOut className="h-4 w-4" aria-hidden />
              </button>
            </div>
          </aside>
        </div>
      )}

      <LateCrewContext.Provider value={late}>
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">{children}</div>
        {lateOpen && <Dialog title="Perlu dihubungi" wide onClose={() => setLateOpen(false)}><div className="-mx-5"><LateCrewList /></div><div className="flex justify-end"><button type="button" onClick={() => setLateOpen(false)} className="btn btn-secondary px-4">Tutup</button></div></Dialog>}
      </LateCrewContext.Provider>
      {accountOpen && user && (
        <AccountDialog user={user} onClose={() => setAccountOpen(false)} onChanged={(u) => setUser(u)} />
      )}
    </div>
  );
}
