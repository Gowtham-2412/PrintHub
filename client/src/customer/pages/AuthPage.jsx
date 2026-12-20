import React, { useContext, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'react-hot-toast';
import { ArrowLeft, Sun, Moon } from 'lucide-react';
import { AuthContext } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import BrandMark from '../../components/BrandMark';

const AuthPage = ({ type }) => {
  const navigate = useNavigate();
  const { login, register } = useContext(AuthContext);
  const { theme, toggleTheme } = useTheme();

  const [form, setForm] = useState({
    name: '',
    businessName: '',
    email: '',
    password: '',
    phone: '',
  });
  const [loading, setLoading] = useState(false);

  const handleChange = (e) => {
    setForm((prev) => ({ ...prev, [e.target.name]: e.target.value }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);

    try {
      if (type === 'login') {
        const response = await login(form.email, form.password);
        toast.success(`Welcome back, ${response.user.name}`);
        navigate('/admin');
      } else {
        if (!form.name.trim() || !form.email.trim() || form.password.length < 8) {
          toast.error('Please enter your name, email, and a password (min 8 characters)');
          setLoading(false);
          return;
        }

        const response = await register({
          name: form.name.trim(),
          businessName: form.businessName.trim() || undefined,
          email: form.email.trim(),
          password: form.password,
          phone: form.phone.trim(),
          role: 'shop_owner',
        });
        toast.success(`Shop account created for ${response.user.name}`);
        navigate('/admin');
      }
    } catch (error) {
      const message = error.response?.data?.message || 'Authentication failed';
      toast.error(message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col justify-between p-4 sm:p-6">
      <div className="mx-auto flex w-full max-w-4xl items-center justify-between">
        <button
          type="button"
          onClick={() => navigate('/')}
          className="inline-flex items-center gap-1.5 rounded-md border border-border bg-card px-3 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
        >
          <ArrowLeft size={14} /> Back to PrintHub
        </button>

        <button
          type="button"
          onClick={toggleTheme}
          className="rounded-md border border-border bg-card p-1.5 text-muted-foreground transition-colors hover:text-foreground"
          aria-label="Toggle theme"
        >
          {theme === 'dark' ? <Sun size={15} /> : <Moon size={15} />}
        </button>
      </div>

      <div className="mx-auto my-8 grid w-full max-w-4xl overflow-hidden rounded-lg border border-border bg-card md:grid-cols-[1.15fr_0.85fr]">
        <div className="p-6 sm:p-10">
          <div className="mb-6 space-y-2">
            <div className="flex items-center gap-2">
              <BrandMark size={24} />
              <span className="text-sm font-semibold text-muted-foreground">Shop Console</span>
            </div>
            <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
              {type === 'login' ? 'Sign in to your shop' : 'Register your print shop'}
            </h1>
            <p className="text-sm text-muted-foreground">
              {type === 'login'
                ? 'Open your counter queue, QR code, and local document storage.'
                : 'Set up your public shop link, service rates, and counter QR poster.'}
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {type === 'register' && (
              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-muted-foreground">
                    Your Name *
                  </label>
                  <input
                    type="text"
                    name="name"
                    value={form.name}
                    onChange={handleChange}
                    placeholder="Ravi Kumar"
                    required
                    className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm outline-none focus:border-primary"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-muted-foreground">
                    Print Shop Name
                  </label>
                  <input
                    type="text"
                    name="businessName"
                    value={form.businessName}
                    onChange={handleChange}
                    placeholder="Sai Digital Prints"
                    className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm outline-none focus:border-primary"
                  />
                </div>
              </div>
            )}

            <div>
              <label className="mb-1 block text-xs font-medium text-muted-foreground">
                Email Address *
              </label>
              <input
                type="email"
                name="email"
                value={form.email}
                onChange={handleChange}
                placeholder="owner@printshop.com"
                required
                className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm outline-none focus:border-primary"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-muted-foreground">
                Password *
              </label>
              <input
                type="password"
                name="password"
                value={form.password}
                onChange={handleChange}
                placeholder={type === 'register' ? 'Minimum 8 characters' : 'Enter your password'}
                required
                className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm outline-none focus:border-primary"
              />
            </div>

            {type === 'register' && (
              <div>
                <label className="mb-1 block text-xs font-medium text-muted-foreground">
                  Shop Phone Number
                </label>
                <input
                  type="tel"
                  name="phone"
                  value={form.phone}
                  onChange={handleChange}
                  placeholder="+91 98765 43210"
                  className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm outline-none focus:border-primary"
                />
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="mt-2 h-10 w-full rounded-md bg-primary text-sm font-medium text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-50"
            >
              {loading ? 'Please wait...' : type === 'login' ? 'Sign In' : 'Create Shop Account'}
            </button>
          </form>

          <p className="mt-6 text-sm text-muted-foreground">
            {type === 'login' ? 'New to PrintHub?' : 'Already have a shop account?'}{' '}
            <button
              type="button"
              onClick={() => navigate(type === 'login' ? '/register' : '/login')}
              className="font-medium text-primary hover:underline"
            >
              {type === 'login' ? 'Register your print shop' : 'Sign in'}
            </button>
          </p>
        </div>

        <aside className="hidden flex-col justify-between border-l border-border bg-secondary p-8 md:flex">
          <div className="space-y-4">
            <p className="text-xs font-medium text-muted-foreground">
              What you get
            </p>
            <h2 className="text-xl font-semibold leading-snug">
              A private print desk for every shop.
            </h2>
            <ul className="space-y-3 text-xs leading-relaxed text-muted-foreground">
              <li className="border-l-2 border-primary/40 pl-3">
                <strong className="block text-foreground">Permanent Counter QR</strong>
                Printable PNG &amp; SVG posters pointing to your shop&apos;s public page.
              </li>
              <li className="border-l-2 border-primary/40 pl-3">
                <strong className="block text-foreground">Direct Browser Reception</strong>
                Accept transfers and save verified files straight to your local browser storage.
              </li>
              <li className="border-l-2 border-primary/40 pl-3">
                <strong className="block text-foreground">Order &amp; Billing Ledger</strong>
                Track pending jobs, set final print charges, and notify customers live.
              </li>
            </ul>
          </div>

          <p className="text-[11px] text-muted-foreground">
            Customers never need an account or app to send documents to your shop.
          </p>
        </aside>
      </div>

      <div className="mx-auto w-full max-w-4xl text-center text-xs text-muted-foreground">
        PrintHub · Direct Peer-to-Peer Print Counter
      </div>
    </div>
  );
};

export default AuthPage;
