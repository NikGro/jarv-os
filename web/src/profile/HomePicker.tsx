import type { Place } from '@jarvos/schema';
import { Loader2, MapPin, Search, X } from 'lucide-react';
import { lazy, Suspense, useEffect, useRef, useState, type SubmitEvent } from 'react';
import { ErrorNote } from '@/components/error-note';
import { IconButton } from '@/components/icon-button';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useI18n } from '@/i18n';
import { placeAt, searchPlaces } from '@/profile/nominatim';

const HomeMap = lazy(() => import('@/profile/HomeMap').then((m) => ({ default: m.HomeMap })));

/** Ob diese Person OpenStreetMap schon zugestimmt hat; gilt für diesen Browser. */
const CONSENT_KEY = 'jarvos.osm';

function useMapConsent(): [boolean, () => void] {
  const [allowed, setAllowed] = useState(() => localStorage.getItem(CONSENT_KEY) === 'ja');
  return [
    allowed,
    () => {
      localStorage.setItem(CONSENT_KEY, 'ja');
      setAllowed(true);
    },
  ];
}

/**
 * Wohnort wählen: Adresse suchen oder auf die Karte tippen. Karte und Suche kommen von
 * OpenStreetMap und laden erst, wenn die Person zustimmt.
 */
export function HomePicker({
  value,
  onChange,
}: {
  value: Place | null;
  onChange: (place: Place | null) => void;
}) {
  const { t, locale } = useI18n();
  const [allowed, allow] = useMapConsent();
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<Place[] | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const request = useRef<AbortController | null>(null);

  useEffect(() => () => request.current?.abort(), []);

  const run = (task: (signal: AbortSignal) => Promise<void>) => {
    request.current?.abort();
    const abort = new AbortController();
    request.current = abort;
    setPending(true);
    setError(null);
    task(abort.signal)
      .catch((e: unknown) => {
        if (!abort.signal.aborted) setError(t('profile.home.failed', { reason: String(e) }));
      })
      .finally(() => {
        if (request.current === abort) setPending(false);
      });
  };

  const search = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    const text = query.trim();
    if (!text) return;
    run(async (signal) => {
      setResults(await searchPlaces(text, locale, signal));
    });
  };

  const pickPoint = (lat: number, lon: number) => {
    setResults(null);
    run(async (signal) => {
      onChange(await placeAt(lat, lon, locale, signal));
    });
  };

  if (!allowed) {
    return (
      <div className="grid justify-items-start gap-3 rounded-2xl border border-dashed p-4">
        <p className="text-sm text-muted-foreground">{t('profile.home.consent')}</p>
        <Button variant="secondary" onClick={allow}>
          <MapPin />
          {t('profile.home.load')}
        </Button>
      </div>
    );
  }

  return (
    <div className="grid gap-3">
      <form className="flex gap-2" onSubmit={search} role="search">
        <Input
          value={query}
          placeholder={t('profile.home.search')}
          aria-label={t('profile.home.search')}
          autoComplete="street-address"
          onChange={(e) => {
            setQuery(e.target.value);
          }}
        />
        <Button type="submit" variant="secondary" disabled={pending || !query.trim()}>
          {pending ? <Loader2 className="animate-spin" /> : <Search />}
          <span className="max-sm:sr-only">{t('profile.home.find')}</span>
        </Button>
      </form>
      {results && (
        <ul className="grid overflow-hidden rounded-2xl border bg-card" aria-live="polite">
          {results.length === 0 && (
            <li className="p-3 text-sm text-muted-foreground">{t('profile.home.none')}</li>
          )}
          {results.map((place) => (
            <li
              key={`${String(place.lat)},${String(place.lon)}`}
              className="border-t first:border-t-0"
            >
              <button
                type="button"
                className="flex w-full items-start gap-2 p-3 text-left text-sm hover:bg-accent focus-visible:bg-accent focus-visible:outline-none"
                onClick={() => {
                  onChange(place);
                  setResults(null);
                  setQuery('');
                }}
              >
                <MapPin className="mt-0.5 size-4 shrink-0 text-primary" />
                {place.label}
              </button>
            </li>
          ))}
        </ul>
      )}
      <Suspense fallback={<div className="h-56 rounded-2xl border bg-muted sm:h-64" />}>
        <HomeMap place={value} label={t('profile.home.map')} onPick={pickPoint} />
      </Suspense>
      <div className="flex min-h-9 items-center gap-2 text-sm">
        <MapPin className="size-4 shrink-0 text-primary" />
        <span className={value ? 'min-w-0 flex-1' : 'min-w-0 flex-1 text-muted-foreground'}>
          {value?.label ?? t('profile.home.empty')}
        </span>
        {value && (
          <IconButton
            icon={X}
            label={t('profile.home.clear')}
            variant="ghost"
            onClick={() => {
              onChange(null);
            }}
          />
        )}
      </div>
      <ErrorNote error={error} />
    </div>
  );
}
