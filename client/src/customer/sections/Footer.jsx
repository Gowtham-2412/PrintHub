import React from 'react';
import { useNavigate } from 'react-router-dom';
import BrandMark from '../../components/BrandMark';

const Footer = () => {
  const navigate = useNavigate();

  return (
    <footer className="border-t border-border bg-card py-10 text-muted-foreground">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <div className="flex flex-col justify-between gap-6 sm:flex-row sm:items-center">
          <div className="space-y-1.5">
            <button
              type="button"
              onClick={() => navigate('/')}
              className="flex items-center gap-2 text-left"
            >
              <BrandMark size={22} />
              <span className="text-base font-semibold text-foreground">PrintHub</span>
            </button>
            <p className="text-xs">
              Direct browser-to-counter document transfer &amp; shop management.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-5 text-xs font-medium">
            <button
              type="button"
              onClick={() => navigate('/register')}
              className="transition-colors hover:text-foreground"
            >
              Register a Print Shop
            </button>
            <button
              type="button"
              onClick={() => navigate('/login')}
              className="transition-colors hover:text-foreground"
            >
              Shop Console Login
            </button>
            <span className="text-muted-foreground/80">
              Temporary encrypted cloud storage · Automatic expiry
            </span>
          </div>
        </div>

        <div className="mt-6 flex flex-col justify-between gap-2 border-t border-border pt-5 text-xs sm:flex-row">
          <p>&copy; {new Date().getFullYear()} PrintHub</p>
          <p>Files transfer directly between customer and shop browsers.</p>
        </div>
      </div>
    </footer>
  );
};

export default Footer;
