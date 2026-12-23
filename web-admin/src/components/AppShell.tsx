'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ChevronRight, LogOut, Menu, X } from 'lucide-react';
import { clearSession, getSessionUser, type SessionUser } from '@/lib/auth';
import { findMenu, LIMITED_MENUS, MENU_MODULES, NAV_ITEMS, ROLE_LABEL, SETTINGS, SETTINGS_ITEMS, visibleTabs, type NavItem } from '@/lib/navigation';
import AccountDialog from '@/components/AccountDialog';
import { apiFetch } from '@/lib/api';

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

  function logout() {
    clearSession();
    router.replace('/login');
  }

  const displayName = user?.fullName || user?.username || '';

  // Hanya satu menu terbuka; berpindah halaman membuka menu tempat halaman itu berada
  const activeParent = SETTINGS_ITEMS.some((i) => i.id === activeId) ? SETTINGS.id : activeId;
  const [open, setOpen] = useState<string | null>(activeParent);
  useEffect(() => setOpen(activeParent), [activeParent]);
  // Isi menu di bagian bawah (Pengaturan) langsung terlihat begitu dibuka
  const navRef = useRef<HTMLElement>(null);
  useEffect(() => {
    navRef.current?.querySelector('[aria-expanded=true]')?.parentElement?.scrollIntoView({ block: 'nearest' });
  }, [open]);

  const tabsOf = (item: NavItem) => visibleTabs(item.id, user?.role, [...hidden, ...denied]);
  const only = user ? LIMITED_MENUS[user.role] : undefined;
  const allowed = (item: NavItem) =>
    (!only || item.id === only.menu) && !MENU_MODULES[item.id]?.every((m) => hidden.includes(m)) && tabsOf(item).length > 0;
  const settings = SETTINGS_ITEMS.filter(allowed);

  const rowClass = (state: 'active' | 'parent' | 'idle') =>
    `flex min-h-11 w-full items-center gap-3 rounded-md px-3 py-2 text-left text-sm transition-colors lg:min-h-9 ${
      state === 'active'
        ? 'bg-brand-400 font-semibold text-ink'
        : `text-white hover:bg-ink-700 active:bg-ink-600 ${state === 'parent' ? 'bg-ink-700 font-semibold' : 'font-medium'}`
    }`;

  /** Satu tujuan: tab di dalam menu, atau menu yang isinya hanya satu. */
  function renderLink(item: NavItem, tabId: string, content: React.ReactNode) {
    const active = item.id === activeId && tabId === activeTab;
    const key = `${item.id}/${tabId}`;
    const props = { 'aria-current': active ? ('page' as const) : undefined, className: rowClass(active ? 'active' : 'idle') };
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

  const renderLabel = (item: Pick<NavItem, 'id' | 'label' | 'icon'>, active: boolean) => {
    const count = counts?.[item.id];
    return (
      <>
        <item.icon className="h-4 w-4 shrink-0" aria-hidden />
        <span className="flex-1">{item.label}</span>
        {count ? (
          <span className={`rounded px-1.5 text-xs font-semibold leading-5 ${active ? 'bg-ink text-white' : 'bg-brand-400 text-ink'}`} aria-label={`${count} menunggu`}>
            {count}
          </span>
        ) : null}
      </>
    );
  };

  function renderFolder(item: Pick<NavItem, 'id' | 'label' | 'icon'>, children: React.ReactNode) {
    const isOpen = open === item.id;
    return (
      <div key={item.id}>
        <button
          type="button"
          onClick={() => setOpen(isOpen ? null : item.id)}
          aria-expanded={isOpen}
          className={rowClass(!isOpen && item.id === activeParent ? 'parent' : 'idle')}
        >
          {renderLabel(item, false)}
          <ChevronRight className={`h-4 w-4 shrink-0 text-slate-300 transition-transform ${isOpen ? 'rotate-90' : ''}`} aria-hidden />
        </button>
        {isOpen && <div className="mb-1 ml-5 mt-0.5 space-y-0.5 border-l border-ink-600 pl-2">{children}</div>}
      </div>
    );
  }

  function renderItem(item: NavItem) {
    const tabs = tabsOf(item);
    if (tabs.length === 1) return renderLink(item, tabs[0].id, renderLabel(item, item.id === activeId));
    return renderFolder(item, tabs.map((t) => renderLink(item, t.id, t.label)));
  }

  const activeItem = findMenu(activeId);
  const activeTabs = activeItem ? tabsOf(activeItem) : [];
  const tabLabel = activeTabs.length > 1 ? activeTabs.find((t) => t.id === activeTab)?.label : undefined;

  return (
    <div className="relative flex h-screen overflow-hidden bg-canvas">
      {drawerOpen && (
        <div className="fixed inset-0 z-40 bg-slate-950/50 lg:hidden" onClick={() => setDrawerOpen(false)} aria-hidden />
      )}

      <aside
        className={`fixed inset-y-0 left-0 z-50 flex w-64 shrink-0 flex-col bg-ink-800 text-white transition-transform lg:static lg:translate-x-0 ${
          drawerOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
        aria-label="Navigasi utama"
      >
        <div className="flex h-14 shrink-0 items-center justify-between border-b border-white/15 px-4">
          <Link href="/" onClick={() => setDrawerOpen(false)} className="flex items-center gap-2.5 rounded-md">
            <img src="/logo-barokah.jpg" alt="Barokah Grup" width={80} height={32} className="h-8 w-auto rounded" />
            <span className="border-l border-white/40 pl-2.5 text-sm font-semibold">HRIS</span>
          </Link>
          <button
            type="button"
            onClick={() => setDrawerOpen(false)}
            className="flex h-11 w-11 items-center justify-center rounded-md text-white hover:bg-ink-700 lg:hidden"
            aria-label="Tutup menu"
          >
            <X className="h-5 w-5" aria-hidden />
          </button>
        </div>

        <nav ref={navRef} aria-label="Menu utama" className="flex-1 space-y-0.5 overflow-y-auto [color-scheme:dark] px-3 py-3">
          {NAV_ITEMS.filter(allowed).map(renderItem)}
          {settings.length > 0 &&
            renderFolder(
              SETTINGS,
              settings.map((item) => (
                <div key={item.id} className="space-y-0.5 pb-1">
                  <p className="px-3 pt-1 text-xs font-semibold text-slate-300">{item.label}</p>
                  {tabsOf(item).map((t) => renderLink(item, t.id, t.label))}
                </div>
              )),
            )}
        </nav>

        <div className="flex shrink-0 items-center gap-3 border-t border-white/15 px-4 py-3">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-ink text-xs font-semibold text-white">
            {initials(displayName) || '?'}
          </div>
          <button
            type="button"
            onClick={() => setAccountOpen(true)}
            className="-my-1 min-w-0 flex-1 rounded-md px-1.5 py-1 text-left hover:bg-ink-700"
            title="Akun saya: ganti password atau username"
          >
            <p className="truncate text-sm font-medium text-white">{displayName || 'Memuat…'}</p>
            <p className="truncate text-xs text-slate-300">{user ? `${ROLE_LABEL[user.role] ?? user.role} · Akun saya` : ''}</p>
          </button>
          <button
            type="button"
            onClick={logout}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-white hover:bg-ink-700 lg:h-9 lg:w-9"
            aria-label="Keluar"
            title="Keluar"
          >
            <LogOut className="h-4 w-4" aria-hidden />
          </button>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-14 shrink-0 items-center gap-3 border-b border-slate-200 bg-canvas px-4 sm:px-6">
          <button
            type="button"
            onClick={() => setDrawerOpen(true)}
            className="-ml-2 flex h-11 w-11 items-center justify-center rounded-md text-slate-600 hover:bg-slate-100 lg:hidden"
            aria-label="Buka menu"
          >
            <Menu className="h-5 w-5" aria-hidden />
          </button>
          <h1 className="min-w-0 flex-1 truncate text-base font-semibold text-slate-900">
            {tabLabel ? <><span className="hidden font-medium text-slate-600 sm:inline">{activeItem?.label} · </span>{tabLabel}</> : activeItem?.label}
          </h1>
          {headerActions && <div className="flex shrink-0 items-center gap-2">{headerActions}</div>}
        </header>
        <div className="flex min-h-0 flex-1 flex-col">{children}</div>
      </div>
      {accountOpen && user && (
        <AccountDialog user={user} onClose={() => setAccountOpen(false)} onChanged={(u) => setUser(u)} />
      )}
    </div>
  );
}
