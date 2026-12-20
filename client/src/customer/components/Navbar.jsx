import React, { useContext, useState } from 'react';
import { LogOut, Menu, X, Sun, Moon, LayoutDashboard } from 'lucide-react';
import { useNavigate, useLocation } from 'react-router-dom';
import { AuthContext } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import BrandMark from '../../components/BrandMark';

const Navbar = () => {
  const { user, logout, loading } = useContext(AuthContext);
  const { theme, toggleTheme } = useTheme();
  const navigate = useNavigate();
  const location = useLocation();
  const [isMenuOpen, setIsMenuOpen] = useState(false);

  const isHome = location.pathname === '/';

  const handleScroll = (id) => {
    if (!isHome) {
      navigate('/');
      setTimeout(() => {
        document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' });
      }, 100);
    } else {
      document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' });
    }
  };

  return (
    <header className="sticky top-0 z-50 w-full border-b border-border bg-background">
      <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-4 sm:px-6">
        <button
          type="button"
          onClick={() => navigate('/')}
        >
          <BrandMark/>
        </button>

        <nav className="hidden items-center gap-6 md:flex">
          <button
            type="button"
            onClick={() => handleScroll('shops')}
            className="text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
          >
            Print Shops
          </button>
          <button
            type="button"
            onClick={() => handleScroll('how-it-works')}
            className="text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
          >
            How it Works
          </button>
          <button
            type="button"
            onClick={() => handleScroll('privacy')}
            className="text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
          >
            Privacy &amp; Storage
          </button>
        </nav>

        <div className="hidden items-center gap-2.5 md:flex">
          <button
            type="button"
            onClick={toggleTheme}
            className="rounded-md border border-border bg-card p-1.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            aria-label="Toggle theme"
          >
            {theme === 'dark' ? <Sun size={15} /> : <Moon size={15} />}
          </button>

          {!user ? (
            <>
              <button
                type="button"
                disabled={loading}
                onClick={() => navigate('/login')}
                className="rounded-md px-3 py-1.5 text-sm font-medium text-foreground transition-colors hover:bg-muted"
              >
                Shop Sign In
              </button>
              <button
                type="button"
                disabled={loading}
                onClick={() => navigate('/register')}
                className="rounded-md bg-primary px-3.5 py-1.5 text-sm font-medium text-primary-foreground transition-colors hover:opacity-90"
              >
                Register Shop
              </button>
            </>
          ) : (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => navigate('/admin')}
                className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3.5 py-1.5 text-sm font-medium text-primary-foreground transition-colors hover:opacity-90"
              >
                <LayoutDashboard size={14} /> Shop Console
              </button>
              <button
                type="button"
                disabled={loading}
                onClick={logout}
                className="rounded-md border border-border bg-card p-1.5 text-muted-foreground transition-colors hover:border-destructive/40 hover:text-destructive"
                title="Sign out"
              >
                <LogOut size={15} />
              </button>
            </div>
          )}
        </div>

        <div className="flex items-center gap-2 md:hidden">
          <button
            type="button"
            onClick={toggleTheme}
            className="rounded-md border border-border bg-card p-1.5 text-muted-foreground"
            aria-label="Toggle theme"
          >
            {theme === 'dark' ? <Sun size={15} /> : <Moon size={15} />}
          </button>
          <button
            type="button"
            onClick={() => setIsMenuOpen((p) => !p)}
            className="rounded-md border border-border bg-card p-1.5 text-foreground"
            aria-label="Toggle menu"
          >
            {isMenuOpen ? <X size={18} /> : <Menu size={18} />}
          </button>
        </div>
      </div>

      {isMenuOpen && (
        <div className="border-t border-border bg-card px-4 py-4 md:hidden space-y-3">
          <div className="flex flex-col gap-2">
            <button
              type="button"
              onClick={() => {
                handleScroll('shops');
                setIsMenuOpen(false);
              }}
              className="py-1 text-left text-sm font-medium text-foreground"
            >
              Print Shops
            </button>
            <button
              type="button"
              onClick={() => {
                handleScroll('how-it-works');
                setIsMenuOpen(false);
              }}
              className="py-1 text-left text-sm font-medium text-foreground"
            >
              How it Works
            </button>
          </div>
          <div className="h-px bg-border" />
          {!user ? (
            <div className="flex gap-2.5">
              <button
                type="button"
                onClick={() => {
                  navigate('/login');
                  setIsMenuOpen(false);
                }}
                className="flex-1 rounded-md border border-border bg-background py-2 text-sm font-medium"
              >
                Shop Sign In
              </button>
              <button
                type="button"
                onClick={() => {
                  navigate('/register');
                  setIsMenuOpen(false);
                }}
                className="flex-1 rounded-md bg-primary py-2 text-sm font-medium text-primary-foreground"
              >
                Register Shop
              </button>
            </div>
          ) : (
            <div className="flex gap-2.5">
              <button
                type="button"
                onClick={() => {
                  navigate('/admin');
                  setIsMenuOpen(false);
                }}
                className="flex-1 rounded-md bg-primary py-2 text-sm font-medium text-primary-foreground"
              >
                Open Console
              </button>
              <button
                type="button"
                onClick={() => {
                  logout();
                  setIsMenuOpen(false);
                }}
                className="rounded-md border border-destructive/30 px-4 py-2 text-sm font-medium text-destructive"
              >
                Sign out
              </button>
            </div>
          )}
        </div>
      )}
    </header>
  );
};

export default Navbar;
