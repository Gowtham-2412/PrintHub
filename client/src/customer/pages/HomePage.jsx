import React, { useContext, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, MapPin, Search, Store, Clock } from 'lucide-react';
import Navbar from '../components/Navbar';
import Footer from '../sections/Footer';
import api from '../../services/AxiosSetup';
import { AuthContext } from '../../context/AuthContext';

const HomePage = () => {
  const navigate = useNavigate();
  const { user } = useContext(AuthContext);
  const [shops, setShops] = useState([]);
  const [loadingShops, setLoadingShops] = useState(true);
  const [slugInput, setSlugInput] = useState('');
  const [shopSearch, setShopSearch] = useState('');

  useEffect(() => {
    api
      .get('/shops/public')
      .then(({ data }) => {
        setShops(Array.isArray(data?.shops) ? data.shops : []);
      })
      .catch(() => setShops([]))
      .finally(() => setLoadingShops(false));
  }, []);

  const handleOpenCounter = (e) => {
    e.preventDefault();
    const cleaned = slugInput
      .trim()
      .toLowerCase()
      .replace(/^.*\/shop\//, '')
      .replace(/[^a-z0-9-]/g, '');
    if (cleaned) {
      navigate(`/shop/${cleaned}`);
    }
  };

  const filteredShops = useMemo(() => {
    const q = shopSearch.trim().toLowerCase();
    if (!q) return shops;
    return shops.filter(
      (s) =>
        s.businessName?.toLowerCase().includes(q) ||
        s.city?.toLowerCase().includes(q) ||
        s.state?.toLowerCase().includes(q) ||
        s.slug?.toLowerCase().includes(q)
    );
  }, [shops, shopSearch]);

  return (
    <div className="min-h-screen bg-background text-foreground">
      <Navbar />

      {/* Masthead + Counter Quick Check-In */}
      <section className="border-b border-border bg-secondary">
        <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 lg:py-14">
          <div className="grid grid-cols-1 items-start gap-10 lg:grid-cols-[1.2fr_0.8fr]">
            <div className="space-y-4">
              <p className="text-xs font-medium text-muted-foreground">
                Direct browser-to-counter document printing
              </p>

              <h1 className="text-3xl font-bold leading-tight tracking-tight text-foreground sm:text-5xl">
                Send files straight to the print counter. No cloud uploads, no app needed.
              </h1>

              <p className="max-w-xl text-base leading-relaxed text-muted-foreground">
                Scan a shop&apos;s counter QR code or pick a shop below. Your PDFs, Office documents, and images stream directly from your browser to the shop&apos;s desk over an encrypted peer-to-peer connection.
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <a
                  href="#shops"
                  className="inline-flex items-center gap-2 rounded-md bg-primary px-5 py-2.5 text-sm font-medium text-primary-foreground transition-opacity hover:opacity-90"
                >
                  Browse Print Shops <ArrowRight size={15} />
                </a>
                {user ? (
                  <Link
                    to="/admin"
                    className="inline-flex items-center gap-2 rounded-md border border-border bg-card px-5 py-2.5 text-sm font-medium text-foreground transition-colors hover:bg-muted"
                  >
                    Open Shop Console
                  </Link>
                ) : (
                  <Link
                    to="/register"
                    className="inline-flex items-center gap-2 rounded-md border border-border bg-card px-5 py-2.5 text-sm font-medium text-foreground transition-colors hover:bg-muted"
                  >
                    Register Your Print Shop
                  </Link>
                )}
              </div>
            </div>

            {/* Job Ticket / Direct Counter Opener */}
            <div className="rounded-lg border border-border bg-card p-6">
              <div className="flex items-center justify-between border-b border-dashed border-border pb-3">
                <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Counter Code Check-In
                </span>
                <span className="font-mono text-[11px] text-muted-foreground">DIRECT SEND</span>
              </div>

              <form onSubmit={handleOpenCounter} className="mt-4 space-y-3">
                <label className="block text-xs font-medium text-muted-foreground">
                  Have a shop code or link? Enter it to open their print counter:
                </label>
                <div className="flex items-center overflow-hidden rounded-md border border-input bg-background focus-within:border-primary">
                  <span className="border-r border-border bg-muted px-3 py-2.5 font-mono text-xs text-muted-foreground">
                    /shop/
                  </span>
                  <input
                    type="text"
                    value={slugInput}
                    onChange={(e) => setSlugInput(e.target.value)}
                    placeholder="sai-digital-prints"
                    className="w-full bg-transparent px-3 py-2.5 font-mono text-sm outline-none"
                  />
                </div>
                <button
                  type="submit"
                  className="flex w-full items-center justify-center gap-2 rounded-md bg-foreground px-4 py-2.5 text-sm font-medium text-background transition-opacity hover:opacity-90"
                >
                  Open Print Counter <ArrowRight size={15} />
                </button>
              </form>

              <dl className="mt-5 grid grid-cols-2 gap-3 border-t border-dashed border-border pt-4 text-xs">
                <div>
                  <dt className="text-muted-foreground">Accepted Files</dt>
                  <dd className="mt-0.5 font-medium text-foreground">
                    PDF, Word, Excel, PPT, Images
                  </dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">Storage Policy</dt>
                  <dd className="mt-0.5 font-medium text-foreground">
                    Browser-only · 7-day expiry
                  </dd>
                </div>
              </dl>
            </div>
          </div>
        </div>
      </section>

      {/* Active Print Shops Directory */}
      <section id="shops" className="mx-auto max-w-6xl px-4 py-14 sm:px-6">
        <div className="mb-6 flex flex-col justify-between gap-4 border-b border-border pb-5 sm:flex-row sm:items-end">
          <div>
            <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">
              Print Shops
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Choose a shop to check online availability, paper options, and send documents.
            </p>
          </div>

          <div className="relative w-full sm:w-72">
            <Search
              size={15}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
            />
            <input
              type="text"
              value={shopSearch}
              onChange={(e) => setShopSearch(e.target.value)}
              placeholder="Search by shop name or city..."
              className="h-9 w-full rounded-md border border-input bg-card pl-9 pr-3 text-sm outline-none focus:border-primary"
            />
          </div>
        </div>

        {loadingShops ? (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {[1, 2, 3].map((i) => (
              <div
                key={i}
                className="h-36 animate-pulse rounded-lg border border-border bg-card"
              />
            ))}
          </div>
        ) : filteredShops.length === 0 ? (
          <div className="rounded-lg border border-dashed border-border bg-card p-10 text-center space-y-3">
            <Store className="mx-auto text-muted-foreground" size={26} />
            <p className="text-sm text-muted-foreground">
              {shops.length === 0
                ? 'No print shops are listed yet. Register your shop to generate a counter QR code.'
                : 'No print shops matched your search.'}
            </p>
            {shops.length === 0 && (
              <Link
                to="/register"
                className="inline-flex items-center gap-1.5 rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground"
              >
                Register Print Shop
              </Link>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {filteredShops.map((shop) => (
              <Link
                key={shop._id}
                to={`/shop/${shop.slug}`}
                className="group flex flex-col justify-between rounded-lg border border-border bg-card p-5 transition-colors hover:border-foreground/40"
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="text-base font-semibold text-foreground group-hover:text-primary">
                      {shop.businessName}
                    </h3>
                    <span
                      className={`inline-flex shrink-0 items-center gap-1.5 rounded-sm border px-2 py-0.5 text-[11px] font-medium ${
                        shop.isOnline
                          ? 'border-emerald-600/25 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400'
                          : 'border-rose-600/25 bg-rose-500/10 text-rose-700 dark:text-rose-400'
                      }`}
                    >
                      <span
                        className={`h-1.5 w-1.5 rounded-full ${
                          shop.isOnline ? 'bg-emerald-600' : 'bg-rose-600'
                        }`}
                      />
                      {shop.isOnline ? 'Online' : 'Offline'}
                    </span>
                  </div>

                  <div className="space-y-1 text-xs text-muted-foreground">
                    {(shop.city || shop.state) && (
                      <p className="flex items-center gap-1.5">
                        <MapPin size={12} className="shrink-0" />
                        {[shop.city, shop.state].filter(Boolean).join(', ')}
                      </p>
                    )}
                    {shop.businessHours && (
                      <p className="flex items-center gap-1.5">
                        <Clock size={12} className="shrink-0" />
                        {shop.businessHours}
                      </p>
                    )}
                  </div>

                  <p className="line-clamp-2 pt-1 text-xs leading-relaxed text-muted-foreground">
                    {shop.description || 'Direct browser-to-counter document printing.'}
                  </p>
                </div>

                <div className="mt-4 flex items-center justify-between border-t border-border pt-3 text-xs">
                  <span className="font-mono text-muted-foreground">
                    {shop.enabledServiceCount} service(s)
                  </span>
                  <span className="inline-flex items-center gap-1 font-medium text-primary">
                    Open counter <ArrowRight size={12} />
                  </span>
                </div>
              </Link>
            ))}
          </div>
        )}
      </section>

      {/* Workflow */}
      <section id="how-it-works" className="border-y border-border bg-secondary py-14">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="mb-8 max-w-2xl">
            <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">
              How sending files works
            </h2>
            <p className="mt-1.5 text-sm text-muted-foreground">
              Three straightforward steps from phone to printed sheet.
            </p>
          </div>

          <div className="grid grid-cols-1 divide-y divide-border rounded-lg border border-border bg-card md:grid-cols-3 md:divide-x md:divide-y-0">
            <div className="p-6 space-y-2">
              <span className="font-mono text-xs font-medium text-muted-foreground">01</span>
              <h3 className="text-base font-semibold">Scan &amp; Fill Preferences</h3>
              <p className="text-sm leading-relaxed text-muted-foreground">
                Customers scan the shop&apos;s QR code, pick files, and set copies, colour or B/W, paper size, and single/double-sided printing. Returning details pre-fill locally from their own browser.
              </p>
            </div>
            <div className="p-6 space-y-2">
              <span className="font-mono text-xs font-medium text-muted-foreground">02</span>
              <h3 className="text-base font-semibold">Direct Browser Transfer</h3>
              <p className="text-sm leading-relaxed text-muted-foreground">
                Once the shop accepts, your files transfer directly from your device to the shop&apos;s computer over a private, encrypted connection.
              </p>
            </div>
            <div className="p-6 space-y-2">
              <span className="font-mono text-xs font-medium text-muted-foreground">03</span>
              <h3 className="text-base font-semibold">Print &amp; Auto-Expire</h3>
              <p className="text-sm leading-relaxed text-muted-foreground">
                The shop previews or prints straight from local storage, sends a pickup message back to the customer&apos;s page, and expired records clear automatically after 7 days.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Privacy & Architecture Assurances */}
      <section id="privacy" className="mx-auto max-w-6xl px-4 py-14 sm:px-6">
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-[0.9fr_1.1fr]">
          <div className="space-y-3">
            <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">
              Practical privacy for sensitive documents
            </h2>
            <p className="text-sm leading-relaxed text-muted-foreground">
              ID cards, bank forms, exam papers, and office files never belong in third-party cloud buckets. PrintHub keeps files strictly between customer and shop.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="rounded-lg border border-border bg-card p-5 space-y-1.5">
              <h3 className="text-sm font-semibold">Zero Cloud File Storage</h3>
              <p className="text-xs leading-relaxed text-muted-foreground">
                Files are never uploaded to cloud drives or stored on our servers. Only basic order details are saved so your print job can be tracked.
              </p>
            </div>
            <div className="rounded-lg border border-border bg-card p-5 space-y-1.5">
              <h3 className="text-sm font-semibold">Permanent Shop QR Codes</h3>
              <p className="text-xs leading-relaxed text-muted-foreground">
                Download PNG or SVG counter posters containing only your public shop link—never private tokens.
              </p>
            </div>
            <div className="rounded-lg border border-border bg-card p-5 space-y-1.5">
              <h3 className="text-sm font-semibold">Saved Details Stay Yours</h3>
              <p className="text-xs leading-relaxed text-muted-foreground">
                Your name and phone number stay saved on your own device and are only shared with a shop when you allow it.
              </p>
            </div>
            <div className="rounded-lg border border-border bg-card p-5 space-y-1.5">
              <h3 className="text-sm font-semibold">File Safety &amp; Integrity Checks</h3>
              <p className="text-xs leading-relaxed text-muted-foreground">
                Every file is checked before sending and verified upon arrival to make sure nothing was damaged or altered.
              </p>
            </div>
          </div>
        </div>
      </section>

      <Footer />
    </div>
  );
};

export default HomePage;
