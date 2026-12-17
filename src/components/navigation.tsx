'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { BookOpen, Users, ShieldCheck, Settings2, Flag, Table2, Megaphone } from 'lucide-react';
import { navigationActive, navigationItems } from '@/lib/navigation';
import type { PermissionActor } from '@/lib/permissions';

export const navigationIcons = { recipes: BookOpen, allergens: Table2, noticeboard: Megaphone, feedback: Flag, users: Users, access: ShieldCheck, settings: Settings2 };

export function Navigation({ actor, feedbackCount, unreadNotices, moreOnly }: { actor: PermissionActor; feedbackCount?: number; unreadNotices?: number; moreOnly?: boolean }) {
  const pathname = usePathname();
  return <nav aria-label="Main navigation" className="space-y-1">
    {navigationItems(actor, moreOnly).map(({ href, label, icon }) => {
      const Icon = navigationIcons[icon];
      const active = navigationActive(href, pathname);
      return <Link key={href} href={href} title={label} aria-current={active ? 'page' : undefined} className={`nav-item ${active ? 'nav-active' : ''}`}>
        <Icon size={19} strokeWidth={1.6}/>
        <span className="nav-label">{label}</span>
        {icon === 'feedback' && !!feedbackCount && <span className="feedback-nav-count" aria-label={feedbackCount + ' unresolved reports'}>{feedbackCount}</span>}
        {icon === 'noticeboard' && !!unreadNotices && <span className="feedback-nav-count" aria-label={unreadNotices + ' unread announcements'}>{unreadNotices}</span>}
        <span className="rail-tooltip" aria-hidden="true">{label}</span>
      </Link>;
    })}
  </nav>;
}
