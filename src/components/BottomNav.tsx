import React, { useRef, useState } from 'react';
import {
  Box,
  ChevronDown,
  ChevronUp,
  Home,
  LayoutGrid,
  ShoppingCart,
  User,
} from 'lucide-react';
import type { NavTab } from '../types/store';

interface BottomNavProps {
  activeTab: NavTab;
  cartCount: number;
  onSelectTab: (tab: NavTab) => void;
  onOpenCart: () => void;
}

const SWIPE_THRESHOLD_PX = 24;

export function BottomNav({
  activeTab,
  cartCount,
  onSelectTab,
  onOpenCart,
}: BottomNavProps) {
  const [isHidden, setIsHidden] = useState(false);
  const [dragOffsetY, setDragOffsetY] = useState(0);
  const swipeStartYRef = useRef<number | null>(null);
  const restoreStartYRef = useRef<number | null>(null);

  const handleDockTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length !== 1) return;
    swipeStartYRef.current = e.touches[0].clientY;
    setDragOffsetY(0);
  };

  const handleDockTouchMove = (e: React.TouchEvent) => {
    if (swipeStartYRef.current === null || e.touches.length !== 1) return;
    const delta = e.touches[0].clientY - swipeStartYRef.current;
    if (delta > 0) {
      setDragOffsetY(Math.min(delta, 72));
    }
  };

  const handleDockTouchEnd = () => {
    if (swipeStartYRef.current !== null && dragOffsetY >= SWIPE_THRESHOLD_PX) {
      setIsHidden(true);
    }
    swipeStartYRef.current = null;
    setDragOffsetY(0);
  };

  const handleHandlePointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    swipeStartYRef.current = e.clientY;
    setDragOffsetY(0);
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handleHandlePointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (swipeStartYRef.current === null) return;
    const delta = e.clientY - swipeStartYRef.current;
    if (delta > 0) {
      setDragOffsetY(Math.min(delta, 72));
    }
  };

  const handleHandlePointerUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    const startY = swipeStartYRef.current;
    swipeStartYRef.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    const delta = startY !== null ? e.clientY - startY : 0;
    setDragOffsetY(0);
    // Tap or swipe down hides the dock
    if (delta >= SWIPE_THRESHOLD_PX || Math.abs(delta) < 10) {
      setIsHidden(true);
    }
  };

  const handleRestoreTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length !== 1) return;
    restoreStartYRef.current = e.touches[0].clientY;
  };

  const handleRestoreTouchMove = (e: React.TouchEvent) => {
    if (restoreStartYRef.current === null || e.touches.length !== 1) return;
    const delta = restoreStartYRef.current - e.touches[0].clientY;
    if (delta >= 18) {
      restoreStartYRef.current = null;
      setIsHidden(false);
    }
  };

  const handleRestoreTouchEnd = () => {
    restoreStartYRef.current = null;
  };

  const renderMobileTabButton = (
    tab: NavTab,
    label: string,
    Icon: React.ComponentType<{ className?: string }>
  ) => {
    const isActive = activeTab === tab;
    return (
      <button
        key={tab}
        type="button"
        onClick={() => onSelectTab(tab)}
        aria-current={isActive ? 'page' : undefined}
        className={`relative flex-1 min-w-0 flex flex-col items-center justify-center h-[40px] px-1 rounded-[14px] transition-all duration-200 active:scale-95 focus-visible:outline-2 focus-visible:outline-[#C084FC] ${
          isActive
            ? 'text-white border border-[#D8B4FE]/45'
            : 'text-[#B8B1D9] hover:text-white'
        }`}
        style={
          isActive
            ? {
                background:
                  'linear-gradient(180deg, #9C57FF 0%, #6F32F2 65%, #5521CE 100%)',
                boxShadow:
                  '0 4px 14px rgba(139, 92, 246, 0.5), inset 0 1px 1px rgba(255,255,255,0.32)',
              }
            : undefined
        }
      >
        <Icon
          className={`w-[17px] h-[17px] shrink-0 ${
            isActive ? 'stroke-[2.3]' : 'stroke-[1.85]'
          }`}
        />
        <span
          className={`mt-0.5 text-[9.5px] leading-none whitespace-nowrap truncate max-w-full ${
            isActive ? 'font-bold text-white' : 'font-medium'
          }`}
        >
          {label}
        </span>
      </button>
    );
  };

  return (
    <nav
      aria-label="Primary navigation"
      className="fixed bottom-0 left-0 right-0 z-40 pointer-events-none"
    >
      {/* Mobile & Tablet (< lg): Compact Sleek Floating Bottom Dock with Swipe-Down / Side Hide */}
      <div
        className={`lg:hidden max-w-[360px] w-[calc(100%-20px)] mx-auto pb-[max(0.5rem,env(safe-area-inset-bottom))] transition-all duration-300 ease-out ${
          isHidden
            ? 'translate-y-[145%] opacity-0 pointer-events-none'
            : 'translate-y-0 opacity-100 pointer-events-auto'
        }`}
        style={
          !isHidden && dragOffsetY > 0
            ? {
                transform: `translateY(${dragOffsetY}px)`,
                transition: 'none',
              }
            : undefined
        }
        onTouchStart={handleDockTouchStart}
        onTouchMove={handleDockTouchMove}
        onTouchEnd={handleDockTouchEnd}
      >
        <div
          data-testid="mobile-bottom-nav-dock"
          className="relative flex items-center gap-0.5 h-[52px] px-1.5 rounded-[20px] border border-white/15 bg-[#130F23]/92 backdrop-blur-2xl"
          style={{
            boxShadow:
              '0 10px 28px rgba(4, 2, 16, 0.85), 0 0 18px rgba(124, 58, 237, 0.2), inset 0 1px 0 rgba(255,255,255,0.08)',
          }}
        >
          {renderMobileTabButton('home', 'Home', Home)}
          {renderMobileTabButton('categories', 'Categories', LayoutGrid)}

          {/* Compact Center Glowing Cart Orb */}
          <div className="shrink-0 px-1 flex items-center justify-center relative">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -top-4 w-14 h-10 rounded-full bg-[#8B5CF6]/40 blur-lg"
            />
            <button
              type="button"
              onClick={onOpenCart}
              aria-label={`Open shopping cart${cartCount > 0 ? `, ${cartCount} items` : ''}`}
              className="relative -mt-3.5 w-[44px] h-[44px] rounded-full flex items-center justify-center text-white border-[1.5px] border-[#E9D5FF]/65 transition-transform duration-200 hover:scale-105 active:scale-95 focus-visible:outline-2 focus-visible:outline-white"
              style={{
                background:
                  'radial-gradient(circle at 35% 25%, #C084FC 0%, #8344FF 48%, #4F1EDB 100%)',
                boxShadow:
                  '0 0 20px rgba(139, 92, 246, 0.72), 0 5px 14px rgba(15, 7, 45, 0.85), inset 0 1.5px 3px rgba(255,255,255,0.42)',
              }}
            >
              <ShoppingCart className="w-[19px] h-[19px] stroke-[2.2]" />
              {cartCount > 0 && (
                <span
                  data-testid="cart-badge-count"
                  className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-[#FF4557] text-white text-[10px] font-extrabold flex items-center justify-center border-[1.5px] border-[#130F23] tabular-nums shadow"
                >
                  {cartCount}
                </span>
              )}
            </button>
          </div>

          {renderMobileTabButton('orders', 'Orders', Box)}
          {renderMobileTabButton('profile', 'Profile', User)}

          {/* Compact Side Hide / Swipe-Down Handle Icon */}
          <button
            type="button"
            data-testid="mobile-bottom-nav-hide-btn"
            aria-label="Hide bottom menu bar"
            title="Tap or swipe down to hide menu"
            onPointerDown={handleHandlePointerDown}
            onPointerMove={handleHandlePointerMove}
            onPointerUp={handleHandlePointerUp}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                setIsHidden(true);
              }
            }}
            className="shrink-0 ml-0.5 w-[26px] h-[34px] rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-[#BFB8DF] hover:text-white flex items-center justify-center touch-none transition-colors active:scale-95 focus-visible:outline-2 focus-visible:outline-[#C084FC]"
          >
            <ChevronDown className="w-3.5 h-3.5 stroke-[2.5]" />
          </button>
        </div>
      </div>

      {/* Desktop / Laptop (lg+): Sleek, Ultra-Compact Low-Profile Floating Command Dock */}
      <div
        className={`hidden lg:flex justify-center pb-3.5 px-4 transition-all duration-300 ease-out ${
          isHidden
            ? 'translate-y-[145%] opacity-0 pointer-events-none'
            : 'translate-y-0 opacity-100 pointer-events-none'
        }`}
      >
        <div
          className={`${
            isHidden ? 'pointer-events-none' : 'pointer-events-auto'
          } inline-flex items-center gap-1.5 h-[50px] px-2 rounded-full border border-white/14 bg-[#120E24]/88 backdrop-blur-2xl`}
          style={{
            boxShadow:
              '0 14px 36px rgba(4, 2, 16, 0.85), 0 0 24px rgba(124, 58, 237, 0.2), inset 0 1px 0 rgba(255,255,255,0.08)',
          }}
        >
          {(
            [
              { tab: 'home', label: 'Home', Icon: Home },
              { tab: 'categories', label: 'Categories', Icon: LayoutGrid },
            ] as const
          ).map(({ tab, label, Icon }) => {
            const isActive = activeTab === tab;
            return (
              <button
                key={tab}
                type="button"
                onClick={() => onSelectTab(tab)}
                aria-current={isActive ? 'page' : undefined}
                className={`h-[36px] px-3.5 rounded-full inline-flex items-center gap-2 text-[13px] whitespace-nowrap transition-all duration-200 active:scale-95 focus-visible:outline-2 focus-visible:outline-[#C084FC] ${
                  isActive
                    ? 'text-white font-bold border border-[#D8B4FE]/50'
                    : 'text-[#C4BEDF] hover:text-white hover:bg-white/[0.06] font-medium'
                }`}
                style={
                  isActive
                    ? {
                        background:
                          'linear-gradient(135deg, #9C57FF 0%, #7434F5 60%, #5B21B6 100%)',
                        boxShadow:
                          '0 4px 16px rgba(139, 92, 246, 0.5), inset 0 1px 1px rgba(255,255,255,0.3)',
                      }
                    : undefined
                }
              >
                <Icon className="w-4 h-4 shrink-0 stroke-[2.1]" />
                <span>{label}</span>
              </button>
            );
          })}

          <span aria-hidden="true" className="w-px h-5 bg-white/10 mx-0.5" />

          {/* Compact Integrated Glowing Cart Pill */}
          <button
            type="button"
            onClick={onOpenCart}
            aria-label={`Open shopping cart${cartCount > 0 ? `, ${cartCount} items` : ''}`}
            className="relative h-[36px] px-3.5 rounded-full inline-flex items-center gap-2 text-[13px] font-bold text-white border border-[#E9D5FF]/55 whitespace-nowrap transition-all duration-200 hover:brightness-110 active:scale-95 focus-visible:outline-2 focus-visible:outline-white"
            style={{
              background:
                'linear-gradient(135deg, #B266FF 0%, #7C3AED 55%, #5B21B6 100%)',
              boxShadow:
                '0 4px 18px rgba(139, 92, 246, 0.55), inset 0 1px 1px rgba(255,255,255,0.35)',
            }}
          >
            <ShoppingCart className="w-4 h-4 shrink-0 stroke-[2.3]" />
            <span>Cart</span>
            {cartCount > 0 && (
              <span
                data-testid="desktop-cart-badge-count"
                className="min-w-[19px] h-[19px] px-1 rounded-full bg-[#FF4557] text-white text-[10.5px] font-extrabold flex items-center justify-center tabular-nums shadow"
              >
                {cartCount}
              </span>
            )}
          </button>

          <span aria-hidden="true" className="w-px h-5 bg-white/10 mx-0.5" />

          {(
            [
              { tab: 'orders', label: 'Orders', Icon: Box },
              { tab: 'profile', label: 'Profile', Icon: User },
            ] as const
          ).map(({ tab, label, Icon }) => {
            const isActive = activeTab === tab;
            return (
              <button
                key={tab}
                type="button"
                onClick={() => onSelectTab(tab)}
                aria-current={isActive ? 'page' : undefined}
                className={`h-[36px] px-3.5 rounded-full inline-flex items-center gap-2 text-[13px] whitespace-nowrap transition-all duration-200 active:scale-95 focus-visible:outline-2 focus-visible:outline-[#C084FC] ${
                  isActive
                    ? 'text-white font-bold border border-[#D8B4FE]/50'
                    : 'text-[#C4BEDF] hover:text-white hover:bg-white/[0.06] font-medium'
                }`}
                style={
                  isActive
                    ? {
                        background:
                          'linear-gradient(135deg, #9C57FF 0%, #7434F5 60%, #5B21B6 100%)',
                        boxShadow:
                          '0 4px 16px rgba(139, 92, 246, 0.5), inset 0 1px 1px rgba(255,255,255,0.3)',
                      }
                    : undefined
                }
              >
                <Icon className="w-4 h-4 shrink-0 stroke-[2.1]" />
                <span>{label}</span>
              </button>
            );
          })}

          <span aria-hidden="true" className="w-px h-5 bg-white/10 mx-0.5" />

          <button
            type="button"
            aria-label="Hide bottom menu bar"
            title="Hide bottom menu bar"
            onClick={() => setIsHidden(true)}
            className="w-8 h-8 rounded-full bg-white/[0.05] hover:bg-white/[0.12] border border-white/10 text-[#BFB8DF] hover:text-white flex items-center justify-center transition-colors active:scale-95 focus-visible:outline-2 focus-visible:outline-[#C084FC]"
          >
            <ChevronDown className="w-4 h-4 stroke-[2.3]" />
          </button>
        </div>
      </div>

      {/* Compact Floating Restore Icon when Bottom Menu Bar is Hidden */}
      {isHidden && (
        <div className="fixed bottom-[max(0.55rem,env(safe-area-inset-bottom))] left-1/2 -translate-x-1/2 z-40 pointer-events-auto">
          <button
            type="button"
            data-testid="bottom-nav-restore-btn"
            aria-label="Show bottom menu bar"
            title="Tap or swipe up to show menu"
            onClick={() => setIsHidden(false)}
            onTouchStart={handleRestoreTouchStart}
            onTouchMove={handleRestoreTouchMove}
            onTouchEnd={handleRestoreTouchEnd}
            className="relative h-8 px-3.5 rounded-full border border-[#C084FC]/55 bg-[#151028]/92 backdrop-blur-xl text-white inline-flex items-center justify-center gap-1.5 shadow-[0_6px_22px_rgba(7,4,20,0.85),0_0_16px_rgba(139,92,246,0.45)] transition-transform duration-200 hover:scale-105 active:scale-95 focus-visible:outline-2 focus-visible:outline-[#C084FC]"
          >
            <ChevronUp className="w-4 h-4 text-[#D8B4FE] stroke-[2.6]" />
            {cartCount > 0 && (
              <span className="min-w-[16px] h-[16px] px-1 rounded-full bg-[#FF4557] text-white text-[9.5px] font-extrabold flex items-center justify-center tabular-nums">
                {cartCount}
              </span>
            )}
          </button>
        </div>
      )}
    </nav>
  );
}
