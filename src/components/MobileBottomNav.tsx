import { BookOpen, Grid2X2, Home, ShoppingBag, User } from 'lucide-react';
import { motion } from 'motion/react';
import { AppView } from '../types';
import { toPersianDigits } from '../utils/format';
import { shouldHandleSpaClick } from '../utils/urlRouter';

interface MobileBottomNavProps {
  activeView: AppView;
  cartCount: number;
  isCustomerLoggedIn?: boolean;
  onNavigate: (view: AppView) => void;
  onOpenCart: () => void;
}

export function MobileBottomNav({
  activeView,
  cartCount,
  isCustomerLoggedIn = false,
  onNavigate,
  onOpenCart,
}: MobileBottomNavProps) {
  const navItems: {
    key: string;
    label: string;
    href?: string;
    active: boolean;
    icon: typeof Home;
    onClick: () => void;
  }[] = [
    {
      key: 'store',
      label: 'خانه',
      href: '/',
      active: activeView === 'store',
      icon: Home,
      onClick: () => onNavigate('store'),
    },
    {
      key: 'shop',
      label: 'فروشگاه',
      href: '/shop/all',
      active: activeView === 'shop' || activeView === 'product',
      icon: Grid2X2,
      onClick: () => onNavigate('shop'),
    },
    {
      key: 'cart',
      label: `سبد (${toPersianDigits(cartCount)})`,
      active: false,
      icon: ShoppingBag,
      onClick: onOpenCart,
    },
    {
      key: 'blog',
      label: 'مجله خرید',
      href: '/blog',
      active: activeView === 'blog',
      icon: BookOpen,
      onClick: () => onNavigate('blog'),
    },
    {
      key: 'account',
      label: isCustomerLoggedIn ? 'پنل من' : 'ورود',
      active: activeView === 'account',
      icon: User,
      onClick: () => onNavigate('account'),
    },
  ];

  return (
    <nav
      aria-label="ناوبری سریع موبایل"
      className="md:hidden fixed bottom-0 inset-x-0 z-40 min-h-14 pb-[env(safe-area-inset-bottom)] border-t border-slate-200 bg-white/95 backdrop-blur-md grid grid-cols-5"
    >
      {navItems.map((item) => {
        const Icon = item.icon;
        const sharedClass = `relative flex flex-col items-center justify-center gap-0.5 py-2 px-1 text-[10.5px] font-bold transition-colors min-w-0 ${
          item.active ? 'text-[#6D28D9]' : 'text-slate-500'
        }`;

        const inner = (
          <>
            {item.active && (
              <motion.span
                layoutId="mobile-bottom-active"
                transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                className="absolute top-0 inset-x-3 h-0.5 rounded-full bg-[#6D28D9]"
              />
            )}
            <Icon className="w-4 h-4 shrink-0" />
            <span className="tabular-nums truncate max-w-full">{item.label}</span>
          </>
        );

        if (item.href) {
          return (
            <motion.a
              key={item.key}
              href={item.href}
              whileTap={{ scale: 0.92 }}
              onClick={(e) => {
                if (shouldHandleSpaClick(e)) {
                  e.preventDefault();
                  item.onClick();
                }
              }}
              className={sharedClass}
            >
              {inner}
            </motion.a>
          );
        }

        return (
          <motion.button
            key={item.key}
            whileTap={{ scale: 0.92 }}
            type="button"
            onClick={item.onClick}
            className={sharedClass}
          >
            {inner}
          </motion.button>
        );
      })}
    </nav>
  );
}
