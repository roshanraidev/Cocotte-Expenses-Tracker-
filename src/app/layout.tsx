import type { Metadata, Viewport } from 'next';
import './globals.css';
import { InstallAppProvider } from '@/components/install-app';
export const viewport: Viewport = { width: 'device-width', initialScale: 1, viewportFit: 'cover', themeColor: '#123c2d', interactiveWidget: 'resizes-content' };
export const metadata: Metadata = { title: 'Cocotte Recipe Management', description: 'A professional recipe library for your kitchen.', appleWebApp: { capable: true, title: 'Cocotte' }, icons: { apple: '/icons/cocotte-180.png' } };
export default function RootLayout({ children }: { children: React.ReactNode }) { return <html lang="en-GB"><body><InstallAppProvider>{children}</InstallAppProvider></body></html>; }
