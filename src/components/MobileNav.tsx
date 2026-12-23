'use client';

import { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Ellipsis } from 'lucide-react';
import ModalDialog from './ModalDialog';
import { mobileMoreNavigation, mobileNavigation } from '@/lib/navigation';

export default function MobileNav() {
    const pathname = usePathname();
    const [showMore, setShowMore] = useState(false);

    const isActive = (href: string) => pathname === href || (href !== '/' && !!pathname?.startsWith(href + '/'));
    const moreActive = mobileMoreNavigation.some(item => isActive(item.href));
    const tabClass = (active: boolean) =>
        `flex flex-col items-center justify-center flex-1 h-full transition-colors ${
            active ? 'text-foreground font-medium' : 'text-neutral hover:text-foreground'
        }`;

    return (
        <>
            <nav aria-label="Main" className="md:hidden fixed bottom-0 left-0 right-0 bg-background-secondary border-t border-border z-50 safe-area-bottom">
                <div className="flex items-center justify-around h-16">
                    {mobileNavigation.map((item) => {
                        const active = isActive(item.href);
                        const Icon = item.icon;

                        return (
                            <Link key={item.name} href={item.href} aria-current={active ? 'page' : undefined} className={tabClass(active)}>
                                <Icon className="w-5 h-5 mb-1" />
                                <span className="text-xs font-medium">{item.name}</span>
                            </Link>
                        );
                    })}
                    <button
                        type="button"
                        onClick={() => setShowMore(true)}
                        aria-haspopup="dialog"
                        aria-expanded={showMore}
                        className={tabClass(moreActive)}
                    >
                        <Ellipsis className="w-5 h-5 mb-1" />
                        <span className="text-xs font-medium">More</span>
                    </button>
                </div>
            </nav>

            {showMore && (
                <div className="md:hidden fixed inset-0 modal-backdrop flex items-end z-[60] animate-fade-in" onClick={() => setShowMore(false)}>
                    <ModalDialog
                        isOpen
                        onClose={() => setShowMore(false)}
                        aria-label="More pages"
                        className="w-full bg-background-secondary border-t border-border rounded-t-xl p-3 safe-area-bottom animate-slide-in-bottom"
                    >
                        {mobileMoreNavigation.map((item) => {
                            const active = isActive(item.href);
                            const Icon = item.icon;

                            return (
                                <Link
                                    key={item.name}
                                    href={item.href}
                                    onClick={() => setShowMore(false)}
                                    aria-current={active ? 'page' : undefined}
                                    className={`flex items-center gap-3 px-3 py-3 rounded-lg ${
                                        active ? 'bg-background-tertiary text-foreground font-medium' : 'text-foreground'
                                    }`}
                                >
                                    <Icon className="w-5 h-5 text-neutral" />
                                    {item.name}
                                </Link>
                            );
                        })}
                    </ModalDialog>
                </div>
            )}
        </>
    );
}
