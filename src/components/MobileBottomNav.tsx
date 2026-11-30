import { BookOpen, Grid2X2, Home, ShoppingBag, User } from 'lucide-react';
import { motion } from 'motion/react';
import { AppView } from '../types';
import { toPersianDigits } from '../utils/format';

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
    active: boolean;
    icon: typeof Home;
    onClick: () => void;
  }[] = [
    {
      key: 'store',
      label: 'خانه',
      active: activeView === 'store',
      icon: Home,
      onClick: () => onNavigate('store'),
    },
    {
      key: 'shop',
      label: 'فروشگاه',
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
      active: activeView === 'blog',
      icon: BookOpen,
      onClick: () => onNavigate('blog'),
    },
    {
      key: 'account',
      label: isCustomerLoggedIn ? 'پنل و سفارش‌ها' : 'ورود | عضویت',
      active: activeView === 'account',
      icon: User,
      onClick: () => onNavigate('account'),
    },
  ];

  return (
    <nav
      aria-label="ناوبری سریع موبایل"
      className="md:hidden fixed bottom-0 inset-x-0 z-40 h-14 border-t border-slate-200 bg-white/95 backdrop-blur-md grid grid-cols-5"
    >
      {navItems.map((item) => {
        const Icon = item.icon;
        return (
          <motion.button
            key={item.key}
            whileTap={{ scale: 0.92 }}
            type="button"
            onClick={item.onClick}
            className={`relative flex flex-col items-center justify-center gap-0.5 text-[10.5px] font-bold transition-colors ${
              item.active ? 'text-[#6D28D9]' : 'text-slate-500'
            }`}
          >
            {item.active && (
              <motion.span
                layoutId="mobile-bottom-active"
                transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                className="absolute top-0 inset-x-4 h-0.5 rounded-full bg-[#6D28D9]"
              />
            )}
            <Icon className="w-4 h-4" />
            <span className="tabular-nums">{item.label}</span>
          </motion.button>
        );
      })}
    </nav>
  );
}
