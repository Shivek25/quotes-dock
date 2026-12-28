import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { GoogleGenAI } from '@google/genai';
import { buildCandidateDedupeKey } from '../src/lib/db/repository';
import type { CountryCode } from '../src/lib/db/schema';
import { normalizeInstagramHandle } from '../src/lib/db/seed-data';

interface CliOptions {
  city: string;
  country: CountryCode;
  limit: number;
  replaceCity: boolean;
  dryRun: boolean;
}

interface SerperPlace {
  title?: string;
  address?: string;
  rating?: number;
  ratingCount?: number;
  reviews?: number;
  phoneNumber?: string;
  website?: string;
  category?: string;
}

interface SerperOrganic {
  title?: string;
  link?: string;
  snippet?: string;
  position?: number;
}

type WebsiteStatus = 'none' | 'social' | 'linktree' | 'broken';

interface RawDiscoveredLead {
  businessName: string;
  city: string;
  country: CountryCode;
  coreBrandKey: string;
  phoneKey: string;
  websiteUrl: string;
  websiteStatus: WebsiteStatus;
  verifiedHandle: string | null;
  phoneDisplay: string;
  ratingScore: string;
  reviewCount: number;
  snippet: string;
  source: 'places' | 'organic';
}

interface InspectedCandidate {
  index: number;
  businessName: string;
  city: string;
  country: CountryCode;
  serviceArea: string;
  phoneDisplay: string;
  instagramHandle: string;
  websiteUrl: string;
  websiteStatus: WebsiteStatus;
  ratingScore: string;
  reviewCount: number;
  baseFitScore: number;
  fitSignals: string[];
  hasInstantQuote: boolean;
  servicesObserved: string[];
  personalizationNote: string;
}

interface FinalCandidate {
  businessName: string;
  city: string;
  country: CountryCode;
  serviceArea: string;
  phoneDisplay: string;
  instagramHandle: string;
  websiteUrl: string;
  ratingScore: string;
  reviewCount: number;
  fitScore: number;
  fitSignals: string[];
  hasInstantQuote: boolean;
  personalizationNote: string;
}

const UK_CITY_HINTS = [
  'uk',
  'united kingdom',
  'england',
  'scotland',
  'wales',
  'london',
  'gloucester',
  'cheltenham',
  'manchester',
  'birmingham',
  'bristol',
  'leeds',
  'liverpool',
  'sheffield',
  'edinburgh',
  'glasgow',
  'cardiff',
  'oxford',
  'cambridge',
  'bath',
  'york',
  'reading',
  'brighton',
  'nottingham',
];

const DIRECTORY_DOMAINS = [
  'yelp.',
  'yell.',
  'checkatrade.',
  'bark.com',
  'thumbtack.',
  'reddit.',
  'nextdoor.',
  'autotrader.',
  'groupon.',
  'yellowpages.',
  'trustpilot.',
  'angi.com',
  'bbb.org',
  'mapquest.com',
  'tripadvisor.',
  'manta.com',
  'chamberofcommerce.',
  'foursquare.',
  'cylex',
  'thomsonlocal.',
  'freeindex.',
  'threebestrated.',
  'hotfrog.',
  'fyple.',
  'localsearch.',
  'scoot.co.uk',
  'brownbook.net',
  'find-open.',
  'detaildirectory.',
  'localcarwash.',
  'ukcarwash.',
  'carwash.co.uk',
  'findacarwash.',
  'nearme.',
  '192.com',
  'endole.co.uk',
  'companieshouse.gov.uk',
  'checkacompany.',
  'birdeye.com',
  'nicelocal.',
  'opendi.',
  'cylex-uk.',
  'yably.',
  'tupalo.',
  'wheree.com',
  'alignable.com',
  'porch.com',
  'homeadvisor.com',
  'expertise.com',
  'superpages.com',
  'merchantcircle.com',
  'dexknows.com',
  'citysearch.com',
  'bizapedia.com',
  'opencorporates.com',
  'dnb.com',
  'sunbiz.org',
  'carfax.com',
  'repairpal.com',
  'zoominfo.com',
  'nextdoor.com',
  'finddetailer.',
  'detailmarque.',
  'detailingnearme.',
  'autodetailingnearme.',
  'cardetailingnearme.',
  'localdetailers.',
  'blob.core.windows.net',
  'phonelookup',
  'reversephone',
  'whitepages.',
  'truepeoplesearch.',
  'fastpeoplesearch.',
  'spokeo.',
  'beenverified.',
  'numlookup.',
  'usphonebook.',
  'thatsthem.',
  'mylife.',
  'instantcheckmate.',
  'radaris.',
  'intelius.',
  'peekyou.',
  'cyberbackgroundchecks.',
  'searchpeoplefree.',
  '411.com',
  'anywho.com',
  'whocallsme.',
  '800notes.',
  'tellows.',
  'spamcalls.',
  'phonevalidator.',
];

const PARKED_DOMAIN_HOSTS = [
  'hugedomains.com',
  'sedo.com',
  'sedoparking.com',
  'dan.com',
  'afternic.com',
  'bodis.com',
  'parkingcrew.net',
  'domainmarket.com',
  'sav.com',
];

const SOCIAL_BIO_DOMAINS = [
  'instagram.com',
  'instagr.am',
  'facebook.com',
  'fb.com',
  'linktr.ee',
  'tiktok.com',
];

const NON_CUSTOM_WEB_DOMAINS = [
  ...DIRECTORY_DOMAINS,
  ...SOCIAL_BIO_DOMAINS,
  'youtube.com',
  'youtu.be',
  'wa.me',
  'whatsapp.com',
  'google.com',
  'g.page',
  'maps.app.goo.gl',
  'goo.gl',
  'x.com',
  'twitter.com',
  'linkedin.com',
  'bing.com',
  'threads.net',
  'apple.com',
];

const WEBMAIL_DOMAINS = new Set([
  'gmail.com',
  'outlook.com',
  'hotmail.com',
  'hotmail.co.uk',
  'yahoo.com',
  'yahoo.co.uk',
  'icloud.com',
  'live.com',
  'live.co.uk',
  'aol.com',
  'btinternet.com',
  'sky.com',
  'virginmedia.com',
  'me.com',
  'proton.me',
  'protonmail.com',
]);

const STOP_WORDS = new Set([
  'mobile',
  'car',
  'cars',
  'auto',
  'automotive',
  'vehicle',
  'vehicles',
  'valeting',
  'valet',
  'detailing',
  'detail',
  'detailer',
  'detailers',
  'care',
  'cleaning',
  'clean',
  'wash',
  'washing',
  'services',
  'service',
  'solutions',
  'specialist',
  'specialists',
  'pro',
  'professional',
  'ltd',
  'limited',
  'llc',
  'inc',
  'co',
  'uk',
  'us',
  'the',
  'and',
]);

const PARKED_DOMAIN_MARKERS = [
  'sedoparking',
  'hugedomains',
  'domain for sale',
  'this domain is parked',
  'account suspended',
  'buy this domain',
  'parked free',
  'godaddy.com/forsale',
  'dan.com',
  'afternic',
  'coming soon',
];

const IGNORED_INSTAGRAM_SEGMENTS = new Set([
  'p',
  'reel',
  'reels',
  'explore',
  'stories',
  'accounts',
  'about',
  'login',
  'signup',
  'tv',
  'channel',
  'directory',
  'hashtag',
  'popular',
  'intent',
]);

const IGNORED_FACEBOOK_SEGMENTS = new Set([
  'groups',
  'events',
  'watch',
  'photo',
  'photo.php',
  'story.php',
  'permalink.php',
  'marketplace',
  'gaming',
  'help',
  'login',
  'sharer',
  'share',
  'share.php',
  'plugins',
  'tr',
  'dialog',
  'hashtag',
  'posts',
  'videos',
  'reel',
  'reels',
]);

function stripEmDashes(value: string): string {
  return value.replace(/[\u2013\u2014]/g, '-').replace(/\s+/g, ' ').trim();
}

function loadLocalEnv(): void {
  const envPath = path.resolve(process.cwd(), '.env');
  if (!fs.existsSync(envPath)) return;

  const raw = fs.readFileSync(envPath, 'utf8');
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIndex = trimmed.indexOf('=');
    if (eqIndex <= 0) continue;
    const key = trimmed.slice(0, eqIndex).trim();
    let val = trimmed.slice(eqIndex + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    if (process.env[key] === undefined) {
      process.env[key] = val;
    }
  }
}

function detectCountry(city: string, explicitCountry?: string): CountryCode {
  if (explicitCountry) {
    const upper = explicitCountry.trim().toUpperCase();
    if (upper === 'UK' || upper === 'GB') return 'UK';
    if (upper === 'US' || upper === 'USA') return 'US';
  }
  const lower = city.toLowerCase();
  if (UK_CITY_HINTS.some((hint) => lower.includes(hint))) {
    return 'UK';
  }
  return 'US';
}

function parseCliArgs(argv: string[]): CliOptions {
  let city = '';
  let explicitCountry: string | undefined;
  let limit = 5;
  let replaceCity = false;
  let dryRun = false;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--city' && argv[i + 1]) {
      city = argv[i + 1].trim();
      i += 1;
    } else if (arg.startsWith('--city=')) {
      city = arg.slice('--city='.length).trim();
    } else if (arg === '--country' && argv[i + 1]) {
      explicitCountry = argv[i + 1].trim();
      i += 1;
    } else if (arg.startsWith('--country=')) {
      explicitCountry = arg.slice('--country='.length).trim();
    } else if (arg === '--limit' && argv[i + 1]) {
      const parsed = Number(argv[i + 1]);
      if (!Number.isNaN(parsed)) limit = parsed;
      i += 1;
    } else if (arg.startsWith('--limit=')) {
      const parsed = Number(arg.slice('--limit='.length));
      if (!Number.isNaN(parsed)) limit = parsed;
    } else if (arg === '--replace-city') {
      replaceCity = true;
    } else if (arg === '--dry-run') {
      dryRun = true;
    } else if (!arg.startsWith('--') && !city) {
      city = arg.trim();
    }
  }

  if (!city) {
    console.error(
      'Usage: npm run scout -- --city "Austin, TX" [--country US|UK] [--limit 5] [--replace-city] [--dry-run]'
    );
    process.exit(1);
  }

  return {
    city: stripEmDashes(city),
    country: detectCountry(city, explicitCountry),
    limit: Math.max(1, Math.min(10, Math.round(limit))),
    replaceCity,
    dryRun,
  };
}

function normalizeNameKey(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]/g, '');
}

function extractCoreBrandKey(name: string, city: string): string {
  const cityTokens = new Set<string>();
  for (const tok of city.toLowerCase().split(/[^a-z0-9]+/)) {
    if (tok) {
      cityTokens.add(tok);
      if (tok.length >= 3) {
        cityTokens.add(`${tok}shire`);
      }
    }
  }

  const normalized = name.toLowerCase().replace(/['’.\u2019]/g, '');
  const tokens = normalized
    .split(/[^a-z0-9]+/)
    .filter((tok) => tok.length > 0 && !STOP_WORDS.has(tok) && !cityTokens.has(tok));

  if (tokens.length > 0) {
    return tokens.join('');
  }
  return normalizeNameKey(name);
}

function normalizePhoneKey(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (digits.length < 7) return '';
  return digits.slice(-9);
}

function isDirectoryUrl(url: string): boolean {
  const lower = url.toLowerCase();
  if (DIRECTORY_DOMAINS.some((domain) => lower.includes(domain))) {
    return true;
  }
  try {
    const parsed = new URL(url.trim());
    const host = parsed.hostname.toLowerCase();
    const pathname = parsed.pathname.toLowerCase();
    if (host.includes('directory')) return true;
    if (host.includes('fieldd.co') && pathname.includes('/score/')) return true;
    if (PARKED_DOMAIN_HOSTS.some((d) => host.includes(d))) return true;
    return (
      pathname.includes('/listing/') ||
      pathname.includes('/listings/') ||
      pathname.includes('/directory/') ||
      pathname.includes('/businesses/') ||
      pathname.includes('/places/') ||
      pathname.includes('/place/') ||
      pathname.includes('/company/') ||
      pathname.includes('/profile/') ||
      pathname.includes('/carwash/') ||
      pathname.includes('/detailer/') ||
      pathname.includes('/detailers/')
    );
  } catch {
    return false;
  }
}

function isSocialOrLinktreeUrl(url: string): boolean {
  const lower = url.toLowerCase();
  return SOCIAL_BIO_DOMAINS.some((domain) => lower.includes(domain));
}

function isCustomWebsiteUrl(url: string): boolean {
  try {
    const parsed = new URL(url.trim());
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return false;
    }
    if (isDirectoryUrl(url)) return false;
    const host = parsed.hostname.toLowerCase();
    if (!host || !host.includes('.')) return false;
    return !NON_CUSTOM_WEB_DOMAINS.some((domain) => host.includes(domain));
  } catch {
    return false;
  }
}

function normalizeUrlHref(url: string): string {
  const trimmed = url.trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
    return trimmed;
  }
  return `https://${trimmed}`;
}

function isGoogleRedirectUrl(url: string): boolean {
  try {
    const parsed = new URL(url.trim());
    const host = parsed.hostname.toLowerCase();
    const pathLower = parsed.pathname.toLowerCase();
    return (
      (host === 'google.com' || host.endsWith('.google.com')) &&
      (pathLower === '/goto' || pathLower === '/url')
    );
  } catch {
    return false;
  }
}

async function resolveGoogleRedirectUrl(
  rawUrl: string
): Promise<{ resolvedUrl: string; wasGoogleRedirect: boolean; resolved: boolean }> {
  const trimmed = rawUrl.trim();
  if (!trimmed || !isGoogleRedirectUrl(trimmed)) {
    return { resolvedUrl: trimmed, wasGoogleRedirect: false, resolved: true };
  }

  try {
    const parsed = new URL(trimmed);
    const directParam = parsed.searchParams.get('q') || parsed.searchParams.get('url') || '';
    if (/^https?:\/\//i.test(directParam.trim())) {
      return {
        resolvedUrl: directParam.trim(),
        wasGoogleRedirect: true,
        resolved: true,
      };
    }

    const res = await fetch(trimmed, {
      method: 'GET',
      redirect: 'manual',
      signal: AbortSignal.timeout(7000),
    });

    const location = res.headers.get('location')?.trim() || '';
    if (location) {
      const target = new URL(location, trimmed).toString();
      if (!isGoogleRedirectUrl(target)) {
        return {
          resolvedUrl: target,
          wasGoogleRedirect: true,
          resolved: true,
        };
      }
    }
  } catch {
    // Fail closed below so unresolved GBP redirects are never treated as "no website"
  }

  return {
    resolvedUrl: trimmed,
    wasGoogleRedirect: true,
    resolved: false,
  };
}

function buildPhoneSearchQuery(phoneDisplay: string, country: CountryCode): string {
  const digits = phoneDisplay.replace(/\D/g, '');
  if (digits.length < 7) return '';
  if (country === 'US') {
    const ten = digits.length >= 10 ? digits.slice(-10) : '';
    if (ten.length === 10) {
      const a = ten.slice(0, 3);
      const b = ten.slice(3, 6);
      const c = ten.slice(6, 10);
      return `"(${a}) ${b}-${c}" OR "${a}-${b}-${c}"`;
    }
  }
  const clean = phoneDisplay.trim();
  const compact = digits.slice(-10);
  if (clean && compact && clean.replace(/\s+/g, '') !== compact) {
    return `"${clean}" OR "${compact}"`;
  }
  return clean ? `"${clean}"` : '';
}

async function checkWebsiteAlive(
  url: string
): Promise<{ alive: boolean; html: string; finalUrl: string }> {
  const targetUrl = normalizeUrlHref(url);
  if (!targetUrl) {
    return { alive: false, html: '', finalUrl: '' };
  }

  try {
    const res = await fetch(targetUrl, {
      signal: AbortSignal.timeout(5000),
      redirect: 'follow',
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      },
    });

    const finalUrl = res.url || targetUrl;
    if (
      isSocialOrLinktreeUrl(finalUrl) ||
      isDirectoryUrl(finalUrl) ||
      PARKED_DOMAIN_HOSTS.some((d) => finalUrl.toLowerCase().includes(d))
    ) {
      return { alive: false, html: '', finalUrl };
    }

    if (res.status === 401 || res.status === 403 || res.status === 429) {
      return { alive: true, html: '', finalUrl };
    }

    if (!res.ok) {
      return { alive: false, html: '', finalUrl };
    }

    const html = await res.text().catch(() => '');
    const lowerHtml = html.toLowerCase();
    const isParked = PARKED_DOMAIN_MARKERS.some((marker) => {
      if (!lowerHtml.includes(marker)) return false;
      if (marker === 'coming soon') {
        return lowerHtml.length < 8000;
      }
      return true;
    });

    if (isParked) {
      return { alive: false, html, finalUrl };
    }

    return { alive: true, html, finalUrl };
  } catch {
    return { alive: false, html: '', finalUrl: targetUrl };
  }
}

function isNonProfileSocialUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.toLowerCase();
    const parts = parsed.pathname
      .split('/')
      .map((p) => p.trim().toLowerCase())
      .filter(Boolean);

    if (host.includes('instagram.com') || host.includes('instagr.am')) {
      const first = parts[0] || '';
      if (!first || IGNORED_INSTAGRAM_SEGMENTS.has(first)) return true;
      return false;
    }

    if (host.includes('facebook.com') || host.includes('fb.com')) {
      const first = parts[0] || '';
      if (!first || IGNORED_FACEBOOK_SEGMENTS.has(first)) return true;
      if (parts.some((p) => p === 'posts' || p === 'videos' || p === 'reel')) {
        return true;
      }
      return false;
    }

    return false;
  } catch {
    return false;
  }
}

function extractSocialHandleFromUrl(url: string): string | null {
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.toLowerCase();
    if (isNonProfileSocialUrl(url)) return null;

    const parts = parsed.pathname
      .split('/')
      .map((p) => p.trim())
      .filter(Boolean);

    if (host.includes('instagram.com') || host.includes('instagr.am')) {
      const first = parts[0];
      if (!first || IGNORED_INSTAGRAM_SEGMENTS.has(first.toLowerCase())) {
        return null;
      }
      return normalizeInstagramHandle(first);
    }

    if (host.includes('facebook.com') || host.includes('fb.com')) {
      const first = parts[0];
      if (!first || IGNORED_FACEBOOK_SEGMENTS.has(first.toLowerCase())) {
        return null;
      }
      if (first.toLowerCase() === 'p' && parts[1]) {
        const cleanedSlug = parts[1].replace(/-\d{8,}$/, '').trim();
        return cleanedSlug ? normalizeInstagramHandle(cleanedSlug) : null;
      }
      if (first.toLowerCase() === 'pages' && parts[1]) {
        return normalizeInstagramHandle(parts[1]);
      }
      if (first.toLowerCase().endsWith('.php')) return null;
      return normalizeInstagramHandle(first);
    }

    return null;
  } catch {
    return null;
  }
}

function extractInlineHandleFromTitle(title: string): string | null {
  const match = /\(@([a-zA-Z0-9._]{2,40})\)/.exec(title);
  if (match && match[1]) {
    return normalizeInstagramHandle(match[1]);
  }
  return null;
}

function cleanOrgBusinessName(rawTitle: string): string {
  const withoutSite = rawTitle
    .split('|')[0]
    .split(' - ')[0]
    .split('•')[0]
    .replace(/\(@[^)]+\)/g, '')
    .replace(/Instagram photos and videos/gi, '')
    .replace(/on Instagram/gi, '')
    .replace(/Facebook/gi, '')
    .replace(/\s*\.{2,}$/g, '')
    .trim();
  return stripEmDashes(withoutSite).slice(0, 90);
}

function extractCustomDomainsFromSnippet(text: string): string[] {
  const domains: string[] = [];
  const regex =
    /\b(?:https?:\/\/)?(?:www\.)?([a-z0-9][a-z0-9-]{2,}\.(?:co\.uk|org\.uk|me\.uk|ltd\.uk|uk|com|net|org|io|biz|info))\b/gi;

  let match: RegExpExecArray | null;
  while ((match = regex.exec(text)) !== null) {
    const candidate = (match[1] || '').toLowerCase();
    if (!candidate) continue;

    // Skip email addresses on free webmail hosts
    const charBefore = match.index > 0 ? text[match.index - 1] : '';
    if (charBefore === '@' && WEBMAIL_DOMAINS.has(candidate)) {
      continue;
    }
    if (WEBMAIL_DOMAINS.has(candidate)) continue;
    if (NON_CUSTOM_WEB_DOMAINS.some((d) => candidate.includes(d))) continue;

    if (!domains.includes(candidate)) {
      domains.push(candidate);
    }
  }

  return domains;
}

function extractPhoneFromText(text: string, country: CountryCode): string {
  if (!text) return '';
  if (country === 'UK') {
    const ukMatch =
      /(?:\+44\s?(?:\(0\)\s?)?0?\s?(?:7\d{3}|1\d{3}|2\d{2})|\b0(?:7\d{3}|1\d{3}|2\d{2}))[\s.-]?\d{3}[\s.-]?\d{3,4}\b/.exec(
        text
      );
    if (ukMatch && ukMatch[0]) {
      return ukMatch[0].replace(/\s+/g, ' ').trim();
    }
  } else {
    const usMatch =
      /(?:\+?1[-.\s]?)?\(?\d{3}\)?[-.\s]\d{3}[-.\s]\d{4}\b/.exec(text);
    if (usMatch && usMatch[0]) {
      return usMatch[0].replace(/\s+/g, ' ').trim();
    }
  }
  return '';
}

function isDetailingRelevantText(text: string): boolean {
  const lower = text.toLowerCase();
  const negativeHints = ['top 10', 'best ', 'looking for', 'anyone recommend', 'hiring', 'job '];
  if (negativeHints.some((bad) => lower.includes(bad))) {
    return false;
  }
  return (
    lower.includes('detail') ||
    lower.includes('valet') ||
    lower.includes('ceramic') ||
    lower.includes('gloss') ||
    lower.includes('polish') ||
    lower.includes('car wash') ||
    lower.includes('auto care')
  );
}

async function fetchSerperJson<T>(
  endpoint: 'places' | 'search',
  apiKey: string,
  body: Record<string, unknown>
): Promise<T> {
  const response = await fetch(`https://google.serper.dev/${endpoint}`, {
    method: 'POST',
    headers: {
      'X-API-KEY': apiKey,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(12000),
  });

  if (!response.ok) {
    const text = await response.text().catch(() => '');
    throw new Error(
      `Serper /${endpoint} failed with HTTP ${response.status}: ${text.slice(0, 200)}`
    );
  }

  return (await response.json()) as T;
}

async function discoverCandidates(
  options: CliOptions,
  serperApiKey: string
): Promise<{
  leads: RawDiscoveredLead[];
  knownWebsiteBrandKeys: Map<string, string>;
  knownWebsitePhones: Map<string, string>;
}> {
  const gl = options.country === 'UK' ? 'gb' : 'us';
  const placesQuery =
    options.country === 'UK'
      ? `mobile car valeting detailing ${options.city}`
      : `mobile car detailing ${options.city}`;
  const igSearchQuery =
    options.country === 'UK'
      ? `instagram.com mobile valeting detailing ${options.city}`
      : `instagram.com mobile car detailing ${options.city}`;
  const fbSearchQuery =
    options.country === 'UK'
      ? `facebook.com mobile valeting detailing ${options.city}`
      : `facebook.com mobile car detailing ${options.city}`;

  console.log(
    `[Stage 1] Querying Serper (${options.country}) for no-website/social detailers in "${options.city}"...`
  );

  const [placesP1, placesP2, igSearch, fbSearch] = await Promise.all([
    fetchSerperJson<{ places?: SerperPlace[] }>('places', serperApiKey, {
      q: placesQuery,
      gl,
      page: 1,
    }),
    fetchSerperJson<{ places?: SerperPlace[] }>('places', serperApiKey, {
      q: placesQuery,
      gl,
      page: 2,
    }).catch(() => ({ places: [] as SerperPlace[] })),
    fetchSerperJson<{ organic?: SerperOrganic[] }>('search', serperApiKey, {
      q: igSearchQuery,
      gl,
      num: 15,
    }).catch((err) => {
      console.warn(
        `[Stage 1 Warning] IG search skipped (${err instanceof Error ? err.message : String(err)})`
      );
      return { organic: [] as SerperOrganic[] };
    }),
    fetchSerperJson<{ organic?: SerperOrganic[] }>('search', serperApiKey, {
      q: fbSearchQuery,
      gl,
      num: 15,
    }).catch((err) => {
      console.warn(
        `[Stage 1 Warning] FB search skipped (${err instanceof Error ? err.message : String(err)})`
      );
      return { organic: [] as SerperOrganic[] };
    }),
  ]);

  let allPlaces = [...(placesP1.places ?? []), ...(placesP2.places ?? [])];
  const knownWebsiteBrandKeys = new Map<string, string>();
  const knownWebsitePhones = new Map<string, string>();
  const leadsByKey = new Map<string, RawDiscoveredLead>();
  const brokenUrlCache = new Map<string, boolean>();

  async function processPlacesBatch(placesList: SerperPlace[]): Promise<void> {
    // Pace Google Maps /goto redirect unwrapping (concurrency=3) so Google never burst-throttles
    const checks: Array<{
      place: SerperPlace;
      resolvedWebsite: string;
      alive: boolean;
      checkedCustom: boolean;
      unresolvedGoogleRedirect: boolean;
    }> = [];

    const REDIRECT_BATCH = 3;
    for (let i = 0; i < placesList.length; i += REDIRECT_BATCH) {
      const slice = placesList.slice(i, i + REDIRECT_BATCH);
      const batchResults = await Promise.all(
        slice.map(async (place) => {
          const rawWebsite = (place.website || '').trim();
          if (!rawWebsite) {
            return {
              place,
              resolvedWebsite: '',
              alive: false,
              checkedCustom: false,
              unresolvedGoogleRedirect: false,
            };
          }

          const unwrapped = await resolveGoogleRedirectUrl(rawWebsite);
          if (unwrapped.wasGoogleRedirect && !unwrapped.resolved) {
            return {
              place,
              resolvedWebsite: rawWebsite,
              alive: false,
              checkedCustom: false,
              unresolvedGoogleRedirect: true,
            };
          }

          const website = unwrapped.resolvedUrl;
          if (!website || !isCustomWebsiteUrl(website)) {
            return {
              place,
              resolvedWebsite: website,
              alive: false,
              checkedCustom: false,
              unresolvedGoogleRedirect: false,
            };
          }

          const status = await checkWebsiteAlive(website);
          return {
            place,
            resolvedWebsite: status.finalUrl || website,
            alive: status.alive,
            checkedCustom: true,
            unresolvedGoogleRedirect: false,
          };
        })
      );
      checks.push(...batchResults);
      if (i + REDIRECT_BATCH < placesList.length) {
        await new Promise((resolve) => setTimeout(resolve, 140));
      }
    }

    // Pass 1: record all Maps businesses that already own active custom websites
    for (const { place, resolvedWebsite, alive, checkedCustom, unresolvedGoogleRedirect } of checks) {
      const title = stripEmDashes(place.title || '');
      if (!title) continue;

      if (unresolvedGoogleRedirect) {
        const coreKey = extractCoreBrandKey(title, options.city);
        const phoneKey = normalizePhoneKey(place.phoneNumber || '');
        if (coreKey) knownWebsiteBrandKeys.set(coreKey, resolvedWebsite);
        if (phoneKey) knownWebsitePhones.set(phoneKey, resolvedWebsite);
        console.log(`  [-] Skipping ${title}: unresolved Google Maps website redirect (fail closed)`);
        continue;
      }

      if (!checkedCustom || !alive) continue;

      const coreKey = extractCoreBrandKey(title, options.city);
      const phoneKey = normalizePhoneKey(place.phoneNumber || '');
      if (coreKey) knownWebsiteBrandKeys.set(coreKey, resolvedWebsite);
      if (phoneKey) knownWebsitePhones.set(phoneKey, resolvedWebsite);
      console.log(`  [-] Skipping ${title}: already has active website (${resolvedWebsite})`);
    }

    // Pass 2: admit only Maps places with no website, social/Linktree URL, or dead domain
    for (const { place, resolvedWebsite, alive, checkedCustom, unresolvedGoogleRedirect } of checks) {
      if (unresolvedGoogleRedirect) continue;
      if (checkedCustom && alive) continue;

      const title = stripEmDashes(place.title || '');
      if (!title || title.length < 3) continue;

      const website = resolvedWebsite;
      if (website && isDirectoryUrl(website)) {
        // Treat pure directory link on Maps as no standalone website
      }

      const rawReviews = Number(place.ratingCount ?? place.reviews ?? 0);
      const reviewCount = Number.isFinite(rawReviews) && rawReviews > 0 ? Math.round(rawReviews) : 0;
      if (reviewCount > 180) continue;

      const coreKey = extractCoreBrandKey(title, options.city);
      const phoneDisplay = stripEmDashes(place.phoneNumber || '');
      const phoneKey = normalizePhoneKey(phoneDisplay);

      const knownSite =
        (coreKey && knownWebsiteBrandKeys.get(coreKey)) ||
        (phoneKey && knownWebsitePhones.get(phoneKey));
      if (knownSite) {
        console.log(`  [-] Skipping ${title}: matches known website owner (${knownSite})`);
        continue;
      }

      let websiteStatus: WebsiteStatus = 'none';
      let normalizedSite = website;
      if (website && isDirectoryUrl(website)) {
        websiteStatus = 'none';
        normalizedSite = '';
      } else if (website && website.toLowerCase().includes('linktr.ee')) {
        websiteStatus = 'linktree';
      } else if (website && isSocialOrLinktreeUrl(website)) {
        websiteStatus = 'social';
      } else if (checkedCustom && !alive) {
        websiteStatus = 'broken';
        brokenUrlCache.set(website, true);
      } else if (website && isGoogleRedirectUrl(website)) {
        continue;
      }

      const dedupeKey = coreKey || normalizeNameKey(title);
      if (!dedupeKey || leadsByKey.has(dedupeKey)) continue;

      leadsByKey.set(dedupeKey, {
        businessName: title,
        city: options.city,
        country: options.country,
        coreBrandKey: coreKey,
        phoneKey,
        websiteUrl: normalizedSite,
        websiteStatus,
        verifiedHandle: normalizedSite ? extractSocialHandleFromUrl(normalizedSite) : null,
        phoneDisplay,
        ratingScore: place.rating ? Number(place.rating).toFixed(1) : '4.9',
        reviewCount,
        snippet: stripEmDashes(
          [place.category, place.address].filter(Boolean).join(', ')
        ),
        source: 'places',
      });
    }
  }

  await processPlacesBatch(allPlaces);

  // If fewer than limit + 4 candidates from Maps Pages 1-2, check Page 3 + broader detailing query Pages 1-2
  if (leadsByKey.size < options.limit + 4) {
    const broadQuery =
      options.country === 'UK'
        ? `car detailing valeting near ${options.city}`
        : `car detailing near ${options.city}`;
    const [placesP3, broadP1, broadP2] = await Promise.all([
      fetchSerperJson<{ places?: SerperPlace[] }>('places', serperApiKey, {
        q: placesQuery,
        gl,
        page: 3,
      }).catch(() => ({ places: [] as SerperPlace[] })),
      fetchSerperJson<{ places?: SerperPlace[] }>('places', serperApiKey, {
        q: broadQuery,
        gl,
        page: 1,
      }).catch(() => ({ places: [] as SerperPlace[] })),
      fetchSerperJson<{ places?: SerperPlace[] }>('places', serperApiKey, {
        q: broadQuery,
        gl,
        page: 2,
      }).catch(() => ({ places: [] as SerperPlace[] })),
    ]);

    const extraBatch = [
      ...(placesP3.places ?? []),
      ...(broadP1.places ?? []),
      ...(broadP2.places ?? []),
    ];
    if (extraBatch.length > 0) {
      await processPlacesBatch(extraBatch);
    }
  }

  // Merge organic social search results (Instagram & Facebook)
  const organicResults = [
    ...(igSearch.organic ?? []),
    ...(fbSearch.organic ?? []),
  ];

  for (const org of organicResults) {
    const link = (org.link || '').trim();
    if (!link || isDirectoryUrl(link) || isNonProfileSocialUrl(link)) continue;
    if (!isSocialOrLinktreeUrl(link)) continue;

    const rawTitle = org.title || '';
    const title = cleanOrgBusinessName(rawTitle);
    const snippet = stripEmDashes(org.snippet || '');
    if (!title || title.length < 3) continue;
    if (!isDetailingRelevantText(`${title} ${snippet}`)) continue;

    const coreKey = extractCoreBrandKey(title, options.city);
    const extractedPhone = extractPhoneFromText(`${rawTitle} ${snippet}`, options.country);
    const phoneKey = normalizePhoneKey(extractedPhone);

    const knownSite =
      (coreKey && knownWebsiteBrandKeys.get(coreKey)) ||
      (phoneKey && knownWebsitePhones.get(phoneKey));
    if (knownSite) {
      console.log(`  [-] Skipping ${title}: matches known website owner (${knownSite})`);
      continue;
    }

    // Check if the social snippet itself advertises a custom website domain
    const snippetDomains = extractCustomDomainsFromSnippet(snippet);
    let activeBioWebsite = '';
    for (const domain of snippetDomains) {
      const siteCheck = await checkWebsiteAlive(`https://${domain}`);
      if (siteCheck.alive) {
        activeBioWebsite = `https://${domain}`;
        break;
      }
    }

    if (activeBioWebsite) {
      if (coreKey) knownWebsiteBrandKeys.set(coreKey, activeBioWebsite);
      if (phoneKey) knownWebsitePhones.set(phoneKey, activeBioWebsite);
      console.log(`  [-] Skipping ${title}: social bio lists active website (${activeBioWebsite})`);
      continue;
    }

    const handleFromTitle = extractInlineHandleFromTitle(rawTitle);
    const handleFromUrl = extractSocialHandleFromUrl(link);
    const bestHandle = handleFromTitle || handleFromUrl;

    // Match existing lead by core brand key or phone key
    let existingLead = coreKey ? leadsByKey.get(coreKey) : undefined;
    if (!existingLead && phoneKey) {
      for (const candidate of leadsByKey.values()) {
        if (candidate.phoneKey && candidate.phoneKey === phoneKey) {
          existingLead = candidate;
          break;
        }
      }
    }

    if (existingLead) {
      if (!existingLead.phoneDisplay && extractedPhone) {
        existingLead.phoneDisplay = extractedPhone;
        existingLead.phoneKey = phoneKey;
      }
      if (!existingLead.verifiedHandle && bestHandle) {
        existingLead.verifiedHandle = bestHandle;
      } else if (
        bestHandle &&
        link.toLowerCase().includes('instagram.com') &&
        existingLead.websiteUrl.toLowerCase().includes('facebook.com')
      ) {
        existingLead.verifiedHandle = bestHandle;
      }
      if (!existingLead.websiteUrl) {
        existingLead.websiteUrl = link;
        existingLead.websiteStatus = link.toLowerCase().includes('linktr.ee')
          ? 'linktree'
          : 'social';
      }
      if (snippet && !existingLead.snippet.includes(snippet.slice(0, 24))) {
        existingLead.snippet = `${existingLead.snippet} | ${snippet}`.slice(0, 320);
      }
      continue;
    }

    const dedupeKey = coreKey || normalizeNameKey(title);
    if (!dedupeKey) continue;

    leadsByKey.set(dedupeKey, {
      businessName: title,
      city: options.city,
      country: options.country,
      coreBrandKey: coreKey,
      phoneKey,
      websiteUrl: link,
      websiteStatus: link.toLowerCase().includes('linktr.ee') ? 'linktree' : 'social',
      verifiedHandle: bestHandle,
      phoneDisplay: extractedPhone,
      ratingScore: '4.9',
      reviewCount: 0,
      snippet,
      source: 'organic',
    });
  }

  // Prioritize Maps no-website / broken-website / Linktree and IG-backed leads first
  const sortedLeads = Array.from(leadsByKey.values()).sort((a, b) => {
    const scorePriority = (item: RawDiscoveredLead): number => {
      let p = 0;
      if (item.source === 'places') p += 30;
      if (item.websiteStatus === 'none' || item.websiteStatus === 'broken') p += 20;
      if (item.verifiedHandle) p += 15;
      if (item.phoneDisplay) p += 10;
      return p;
    };
    return scorePriority(b) - scorePriority(a);
  });

  return {
    leads: sortedLeads.slice(0, 20),
    knownWebsiteBrandKeys,
    knownWebsitePhones,
  };
}

function buildDeterministicNote(params: {
  city: string;
  country: CountryCode;
  servicesObserved: string[];
  websiteStatus: WebsiteStatus;
  websiteUrl: string;
  hasPhone: boolean;
  reviewCount: number;
}): string {
  const cityShort = params.city.split(',')[0]?.trim() || params.city;
  const isUk = params.country === 'UK';
  const enquiryWord = isUk ? 'enquiries' : 'inquiries';
  const serviceText =
    params.servicesObserved.length > 0
      ? params.servicesObserved.slice(0, 2).join(' and ')
      : isUk
        ? 'mobile valeting'
        : 'mobile detailing';
  const lowerUrl = params.websiteUrl.toLowerCase();
  const socialName = lowerUrl.includes('instagram.com') || lowerUrl.includes('instagr.am')
    ? 'IG'
    : lowerUrl.includes('facebook.com') || lowerUrl.includes('fb.com')
      ? 'Facebook'
      : 'social DMs';

  let note: string;
  if (params.websiteStatus === 'broken') {
    note = `saw your ${cityShort} ${serviceText} website looks offline right now`;
  } else if (params.websiteStatus === 'linktree') {
    note = `saw you're taking ${serviceText} ${enquiryWord} around ${cityShort} through a Linktree bio with no quick price estimator`;
  } else if (params.websiteStatus === 'social') {
    if (params.reviewCount > 0) {
      note = `saw you've built up ${params.reviewCount} great reviews around ${cityShort} while handling ${serviceText} ${enquiryWord} through ${socialName}`;
    } else {
      note = `saw your ${serviceText} work around ${cityShort} on ${socialName} and noticed you're handling quotes through DMs`;
    }
  } else if (params.reviewCount > 0) {
    note = `saw you've built up ${params.reviewCount} great reviews around ${cityShort} for ${serviceText} while taking ${params.hasPhone ? 'phone' : 'manual'} ${enquiryWord} with no website`;
  } else {
    note = `saw your ${serviceText} listing around ${cityShort} taking ${params.hasPhone ? 'phone' : 'manual'} ${enquiryWord} with no instant quote site yet`;
  }

  return stripEmDashes(note).replace(/[.!]+$/g, '').slice(0, 200);
}

function sanitizeSecondPersonHook(
  rawNote: string,
  businessName: string,
  fallbackNote: string
): string {
  const cleaned = stripEmDashes(rawNote).replace(/[.!]+$/g, '').trim();
  if (cleaned.length < 15 || cleaned.length > 210) {
    return fallbackNote;
  }

  // Reject third-person report phrasing or repeating the shop's name
  const hasThirdPerson = /\b(their|they|them|manages|maintains|operates|offers|provides|relies|backing|can use|can add|would streamline)\b/i.test(
    cleaned
  );
  const addressesDirectly = /\b(you|your|you've|you're)\b/i.test(cleaned);
  const normalizedBiz = businessName.toLowerCase().replace(/[^a-z0-9\s]/g, '').trim();
  const repeatsBusinessName =
    normalizedBiz.length >= 4 && cleaned.toLowerCase().includes(normalizedBiz);

  if (hasThirdPerson || !addressesDirectly || repeatsBusinessName) {
    return fallbackNote;
  }

  if (/^(Saw|Noticed|Loved|Spotted|Just saw)\b/.test(cleaned)) {
    return cleaned.charAt(0).toLowerCase() + cleaned.slice(1);
  }
  return cleaned;
}

function doesOrganicResultBelongToCandidate(
  org: SerperOrganic,
  lead: RawDiscoveredLead,
  city: string,
  organicIndex: number
): boolean {
  const title = org.title || '';
  const snippet = org.snippet || '';
  const link = org.link || '';
  const combined = `${title} ${snippet}`.toLowerCase();

  // Check phone number match first
  if (lead.phoneKey) {
    const digits = `${title} ${snippet}`.replace(/\D/g, '');
    if (digits.includes(lead.phoneKey)) {
      return true;
    }
  }

  // Must at least look automotive/detailing related so another industry doesn't collide
  if (!isDetailingRelevantText(combined) && !link.toLowerCase().includes('detail') && !link.toLowerCase().includes('valet')) {
    return false;
  }

  const orgCoreKey = extractCoreBrandKey(title, city);
  const leadCoreKey = lead.coreBrandKey;

  let hostnameBase = '';
  try {
    hostnameBase = new URL(link).hostname
      .toLowerCase()
      .replace(/^www\./, '')
      .split('.')[0]
      .replace(/[^a-z0-9]/g, '');
  } catch {
    hostnameBase = '';
  }

  const lengthRatio =
    orgCoreKey.length > 0 && leadCoreKey.length > 0
      ? Math.min(orgCoreKey.length, leadCoreKey.length) /
        Math.max(orgCoreKey.length, leadCoreKey.length)
      : 0;

  const brandMatch =
    (leadCoreKey.length >= 2 && orgCoreKey === leadCoreKey) ||
    (leadCoreKey.length >= 4 &&
      orgCoreKey.length >= 4 &&
      lengthRatio >= 0.6 &&
      (orgCoreKey.includes(leadCoreKey) || leadCoreKey.includes(orgCoreKey))) ||
    (leadCoreKey.length >= 4 && hostnameBase.includes(leadCoreKey));

  if (!brandMatch) return false;

  const cityShort = (city.split(',')[0] || city).trim().toLowerCase();
  const mentionsLocalCity = cityShort.length >= 3 && combined.includes(cityShort);

  return mentionsLocalCity || organicIndex < 3;
}

async function inspectCandidateWithCrossCheck(
  lead: RawDiscoveredLead,
  index: number,
  options: CliOptions,
  serperApiKey: string,
  knownWebsiteBrandKeys: Map<string, string>,
  knownWebsitePhones: Map<string, string>
): Promise<InspectedCandidate | null> {
  // Check against keys discovered during earlier Stage 1/2 iterations
  const alreadyKnown =
    (lead.coreBrandKey && knownWebsiteBrandKeys.get(lead.coreBrandKey)) ||
    (lead.phoneKey && knownWebsitePhones.get(lead.phoneKey));
  if (alreadyKnown) {
    console.log(`  [-] Skipping ${lead.businessName}: linked to active website (${alreadyKnown})`);
    return null;
  }

  const cityShort = (options.city.split(',')[0] || options.city).trim();
  const cleanBizQuery = lead.businessName.replace(/[^\w\s.'-]/g, ' ').replace(/\s+/g, ' ').trim();
  const crossCheckQuery = `${cleanBizQuery} ${cityShort}`;
  const phoneSearchQuery = lead.phoneDisplay
    ? buildPhoneSearchQuery(lead.phoneDisplay, options.country)
    : '';
  const gl = options.country === 'UK' ? 'gb' : 'us';

  const [crossCheckData, phoneCheckData] = await Promise.all([
    fetchSerperJson<{ organic?: SerperOrganic[] }>('search', serperApiKey, {
      q: crossCheckQuery,
      gl,
      num: 6,
    }).catch(() => ({ organic: [] as SerperOrganic[] })),
    phoneSearchQuery
      ? fetchSerperJson<{ organic?: SerperOrganic[] }>('search', serperApiKey, {
          q: phoneSearchQuery,
          gl,
          num: 6,
        }).catch(() => ({ organic: [] as SerperOrganic[] }))
      : Promise.resolve({ organic: [] as SerperOrganic[] }),
  ]);

  const seenLinks = new Set<string>();
  const taggedResults: Array<{ org: SerperOrganic; fromPhoneSearch: boolean; idx: number }> = [];
  (crossCheckData.organic ?? []).forEach((org, idx) => {
    const link = (org.link || '').trim();
    if (!link) return;
    seenLinks.add(link.toLowerCase());
    taggedResults.push({ org, fromPhoneSearch: false, idx });
  });
  (phoneCheckData.organic ?? []).forEach((org, idx) => {
    const link = (org.link || '').trim();
    if (!link) return;
    if (seenLinks.has(link.toLowerCase())) {
      const existing = taggedResults.find(
        (item) => (item.org.link || '').trim().toLowerCase() === link.toLowerCase()
      );
      if (existing) existing.fromPhoneSearch = true;
      return;
    }
    seenLinks.add(link.toLowerCase());
    taggedResults.push({ org, fromPhoneSearch: true, idx });
  });

  let hiddenCustomWebsite = '';
  let verifiedIgHandle: string | null = null;
  let verifiedFbHandle: string | null = null;
  let verifiedSocialUrl =
    lead.websiteStatus === 'social' || lead.websiteStatus === 'linktree' ? lead.websiteUrl : '';
  let phoneDisplay = lead.phoneDisplay;
  let combinedSearchText = `${lead.businessName} ${lead.snippet}`;

  for (const { org, fromPhoneSearch, idx: rIdx } of taggedResults) {
    const link = (org.link || '').trim();
    const title = org.title || '';
    const snippet = org.snippet || '';
    if (!link) continue;

    const orgCore = extractCoreBrandKey(cleanOrgBusinessName(title), options.city);
    const digitsInOrg = `${title} ${snippet}`.replace(/\D/g, '');
    const phoneMatch = Boolean(lead.phoneKey && digitsInOrg.includes(lead.phoneKey));
    const coreLenRatio =
      lead.coreBrandKey.length > 0 && orgCore.length > 0
        ? Math.min(lead.coreBrandKey.length, orgCore.length) /
          Math.max(lead.coreBrandKey.length, orgCore.length)
        : 0;
    const coreMatch =
      Boolean(lead.coreBrandKey && orgCore) &&
      (orgCore === lead.coreBrandKey ||
        (lead.coreBrandKey.length >= 4 &&
          orgCore.length >= 4 &&
          coreLenRatio >= 0.6 &&
          (orgCore.includes(lead.coreBrandKey) || lead.coreBrandKey.includes(orgCore))));
    const inlineHandle = extractInlineHandleFromTitle(title) || extractSocialHandleFromUrl(link);
    const handleClean = (inlineHandle || '').replace(/[^a-z0-9]/g, '');
    const handleMatchesBrand = Boolean(
      lead.coreBrandKey.length >= 3 && handleClean.includes(lead.coreBrandKey)
    );

    // Check A1: Did Serper (name or phone search) return a live custom website belonging to this candidate?
    if (isCustomWebsiteUrl(link)) {
      const matchesByName = doesOrganicResultBelongToCandidate(org, lead, options.city, rIdx);
      const snippetLooksAutomotive =
        isDetailingRelevantText(`${title} ${snippet}`) ||
        /detail|valet|ceramic|wrap|tint|wash|auto|car/i.test(link);
      if (matchesByName || ((fromPhoneSearch || phoneMatch) && snippetLooksAutomotive)) {
        const aliveCheck = await checkWebsiteAlive(link);
        if (aliveCheck.alive) {
          const htmlDigits = aliveCheck.html ? aliveCheck.html.replace(/\D/g, '') : '';
          const phoneMatchedOnPage = Boolean(
            lead.phoneKey && htmlDigits && htmlDigits.includes(lead.phoneKey)
          );
          const pageLooksAutomotive = aliveCheck.html
            ? isDetailingRelevantText(aliveCheck.html.slice(0, 25000)) ||
              /wrap|tint|auto|vehicle|paint/i.test(aliveCheck.html.slice(0, 25000))
            : snippetLooksAutomotive;
          if (
            matchesByName ||
            (phoneMatchedOnPage && pageLooksAutomotive) ||
            (fromPhoneSearch && phoneMatch && snippetLooksAutomotive)
          ) {
            hiddenCustomWebsite = aliveCheck.finalUrl || link;
            break;
          }
        }
      }
    }

    // Check A2: Did this candidate's social/directory listing mention a live custom domain in snippet?
    if (coreMatch || phoneMatch || handleMatchesBrand) {
      combinedSearchText += ` ${title} ${snippet}`;

      if (!phoneDisplay) {
        const foundPhone = extractPhoneFromText(`${title} ${snippet}`, options.country);
        if (foundPhone) phoneDisplay = foundPhone;
      }

      const snippetDomains = extractCustomDomainsFromSnippet(snippet);
      for (const domain of snippetDomains) {
        const siteCheck = await checkWebsiteAlive(`https://${domain}`);
        if (siteCheck.alive) {
          hiddenCustomWebsite = siteCheck.finalUrl || `https://${domain}`;
          break;
        }
      }
      if (hiddenCustomWebsite) break;

      // Check B: Extract verified Instagram / Facebook / Linktree handle & URL
      if (!isNonProfileSocialUrl(link)) {
        const lowerLink = link.toLowerCase();
        if (lowerLink.includes('instagram.com') || lowerLink.includes('instagr.am')) {
          const handle = inlineHandle;
          if (handle) {
            verifiedIgHandle = handle;
            verifiedSocialUrl = link;
          }
        } else if (lowerLink.includes('linktr.ee')) {
          if (!verifiedSocialUrl) verifiedSocialUrl = link;
        } else if (lowerLink.includes('facebook.com') || lowerLink.includes('fb.com')) {
          const fbHandle = extractSocialHandleFromUrl(link);
          if (fbHandle && !verifiedFbHandle) {
            verifiedFbHandle = fbHandle;
          }
          if (!verifiedSocialUrl) verifiedSocialUrl = link;
        }
      }
    }
  }

  if (hiddenCustomWebsite) {
    if (lead.coreBrandKey) knownWebsiteBrandKeys.set(lead.coreBrandKey, hiddenCustomWebsite);
    if (lead.phoneKey) knownWebsitePhones.set(lead.phoneKey, hiddenCustomWebsite);
    console.log(
      `  [-] Skipping ${lead.businessName}: Google cross-check found active website (${hiddenCustomWebsite})`
    );
    return null;
  }

  // Recompute final handle preference: Instagram handle > Stage 1 verified handle > Facebook handle > empty (never invent fake handles)
  const extractedHandle = verifiedIgHandle || lead.verifiedHandle || verifiedFbHandle || '';
  const hasVerifiedSocial = Boolean(extractedHandle);

  const signals: string[] = [];
  let score = 20;

  if (lead.websiteStatus === 'broken') {
    score += 35;
    signals.push('Broken/Dead Website Domain');
  } else if (lead.websiteStatus === 'none') {
    score += 35;
    signals.push('No Website on Google');
  }

  if (lead.websiteStatus === 'linktree' || verifiedSocialUrl.toLowerCase().includes('linktr.ee')) {
    score += 25;
    signals.push('Linktree Bio - No Quote Site');
  } else if (
    lead.websiteStatus === 'social' ||
    verifiedSocialUrl.toLowerCase().includes('instagram.com') ||
    verifiedSocialUrl.toLowerCase().includes('facebook.com')
  ) {
    score += 25;
    signals.push('Social-Only (IG/FB) Presence');
  }

  if (lead.reviewCount >= 5 && lead.reviewCount <= 90) {
    score += 15;
    signals.push('Sweet-Spot Reviews');
  }

  const numericRating = Number.parseFloat(lead.ratingScore);
  if (lead.reviewCount > 0 && !Number.isNaN(numericRating) && numericRating >= 4.5) {
    score += 10;
    signals.push('High Rating');
  }

  if (hasVerifiedSocial) {
    score += 10;
    signals.push('Verified Social Profile');
  } else {
    signals.push('Phone / Maps Only (No IG Found)');
  }

  const servicesObserved: string[] = [];
  const lowerCombined = combinedSearchText.toLowerCase();
  const highTicketTerms: Array<[string, string]> = [
    ['ceramic', 'ceramic coating'],
    ['paint correction', 'paint correction'],
    ['interior reset', 'interior reset'],
    ['machine polish', 'machine polishing'],
    ['valet', 'mobile valeting'],
    ['detail', 'full detailing'],
  ];
  for (const [term, label] of highTicketTerms) {
    if (lowerCombined.includes(term) && !servicesObserved.includes(label)) {
      servicesObserved.push(label);
    }
  }

  if (servicesObserved.length > 0) {
    score += 10;
    signals.push('High-Ticket Detailing Menu');
  }

  const finalWebsiteUrl =
    verifiedSocialUrl ||
    (lead.websiteStatus === 'social' || lead.websiteStatus === 'linktree'
      ? lead.websiteUrl
      : '');

  const effectiveWebsiteStatus: WebsiteStatus =
    lead.websiteStatus === 'broken'
      ? 'broken'
      : finalWebsiteUrl.toLowerCase().includes('linktr.ee')
        ? 'linktree'
        : finalWebsiteUrl
          ? 'social'
          : 'none';

  const serviceArea = `${cityShort} & nearby areas`;
  const personalizationNote = buildDeterministicNote({
    city: lead.city,
    country: lead.country,
    servicesObserved,
    websiteStatus: effectiveWebsiteStatus,
    websiteUrl: finalWebsiteUrl,
    hasPhone: Boolean(phoneDisplay),
    reviewCount: lead.reviewCount,
  });

  return {
    index,
    businessName: lead.businessName,
    city: lead.city,
    country: lead.country,
    serviceArea,
    phoneDisplay,
    instagramHandle: extractedHandle,
    websiteUrl: finalWebsiteUrl,
    websiteStatus: effectiveWebsiteStatus,
    ratingScore: lead.ratingScore,
    reviewCount: lead.reviewCount,
    baseFitScore: Math.max(1, Math.min(100, score)),
    fitSignals: signals.slice(0, 6),
    hasInstantQuote: false,
    servicesObserved: servicesObserved.slice(0, 4),
    personalizationNote,
  };
}

async function rankWithGeminiOrFallback(
  candidates: InspectedCandidate[],
  options: CliOptions,
  geminiApiKey: string
): Promise<FinalCandidate[]> {
  const deterministicTop = [...candidates]
    .sort((a, b) => b.baseFitScore - a.baseFitScore || a.reviewCount - b.reviewCount)
    .slice(0, options.limit);

  if (!geminiApiKey) {
    console.warn(
      '[Stage 3] GEMINI_API_KEY is empty. Using deterministic Stage 2 ranking and hooks.'
    );
    return deterministicTop.map((c) => ({
      businessName: c.businessName,
      city: c.city,
      country: c.country,
      serviceArea: c.serviceArea,
      phoneDisplay: c.phoneDisplay,
      instagramHandle: c.instagramHandle,
      websiteUrl: c.websiteUrl,
      ratingScore: c.ratingScore,
      reviewCount: c.reviewCount,
      fitScore: c.baseFitScore,
      fitSignals: c.fitSignals,
      hasInstantQuote: c.hasInstantQuote,
      personalizationNote: c.personalizationNote,
    }));
  }

  const candidateSummaries = candidates.map((c) => {
    const lowerUrl = c.websiteUrl.toLowerCase();
    const socialPlatform = lowerUrl.includes('instagram.com') || lowerUrl.includes('instagr.am')
      ? 'Instagram'
      : lowerUrl.includes('facebook.com') || lowerUrl.includes('fb.com')
        ? 'Facebook'
        : lowerUrl.includes('linktr.ee')
          ? 'Linktree'
          : 'Google Maps / Phone Only';
    return {
      index: c.index,
      businessName: c.businessName,
      city: c.city,
      country: c.country,
      reviewCount: c.reviewCount,
      ratingScore: c.ratingScore,
      websiteStatus: c.websiteStatus,
      socialPlatform,
      socialOrPhoneOnly: true,
      instagramHandle: c.instagramHandle,
      baseFitScore: c.baseFitScore,
      fitSignals: c.fitSignals,
      servicesObserved: c.servicesObserved,
    };
  });

  const cityShort = (options.city.split(',')[0] || options.city).trim();
  const prompt = [
    `You are ranking verified NO-WEBSITE / SOCIAL-ONLY mobile car detailing or valeting prospects in ${options.city} (${options.country}) for a 60-second instant quote calculator preview.`,
    `Every candidate below has been verified to lack an active custom quote website (relying on Google Maps phone, Instagram, Facebook, Linktree, or an offline domain).`,
    `Pick the top ${Math.min(options.limit, candidates.length)} candidates by their exact "index". Prefer candidates with a verified social profile (Instagram/Facebook/Linktree) or local Google reviews.`,
    `For each selected candidate:`,
    `1) Return "fitScore" (integer 1-100).`,
    `2) Return "serviceArea": use "${cityShort} & nearby areas" (NEVER invent random suburbs that were not provided).`,
    `3) Return a short, natural, SECOND-PERSON "personalizationNote" (max 150 chars) written as a casual human opening clause that fits directly after "Hey <Name>, ".`,
    `   STRICT VOICE RULES: ALWAYS address the owner directly as "you" or "your" (NEVER third-person like "SS Detailing manages..." or "their services"). NEVER repeat the businessName inside personalizationNote. Start with a lowercase verb like "saw you've..." or "noticed you're...". Do NOT end with a period. Use UK spelling ("enquiries", "valeting") when country is UK and US spelling ("inquiries", "detailing") when country is US. ONLY mention reviews if reviewCount > 0. ONLY reference the exact "socialPlatform" listed. NEVER claim "great engagement" or unverified metrics. NEVER use em dashes.`,
    `   Good examples: "saw you've built up 56 great reviews around Leeds while handling valeting enquiries through IG" OR "noticed you're taking mobile detailing inquiries around Tampa on Instagram with no quick quote site"`,
    `Candidates JSON:`,
    JSON.stringify(candidateSummaries),
  ].join('\n');

  const responseSchema = {
    type: 'object',
    properties: {
      selected: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            index: { type: 'integer' },
            fitScore: { type: 'integer' },
            serviceArea: { type: 'string' },
            personalizationNote: { type: 'string' },
          },
          required: ['index', 'fitScore', 'serviceArea', 'personalizationNote'],
        },
      },
    },
    required: ['selected'],
  };

  const ai = new GoogleGenAI({
    apiKey: geminiApiKey,
    httpOptions: { timeout: 25_000 },
  });
  const preferredModel = process.env.GEMINI_SCOUT_MODEL?.trim();
  const modelsToTry = Array.from(
    new Set(
      [preferredModel, 'gemini-4-hydrogen', 'gemini-helium', 'gemini-3.5-flash-lite'].filter(
        (m): m is string => Boolean(m)
      )
    )
  );
  let lastError: unknown = null;

  for (const model of modelsToTry) {
    try {
      console.log(`[Stage 3] Calling Gemini Interactions API (${model})...`);
      const interaction = await ai.interactions.create({
        model,
        input: prompt,
        store: false,
        generation_config: {
          thinking_level: 'low',
        },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: responseSchema,
        },
      });

      const rawText = interaction.output_text || '';
      const parsed = JSON.parse(rawText) as {
        selected?: Array<{
          index: number;
          fitScore: number;
          serviceArea: string;
          personalizationNote: string;
        }>;
      };

      if (Array.isArray(parsed.selected) && parsed.selected.length > 0) {
        const byIndex = new Map(candidates.map((c) => [c.index, c]));
        const ranked: FinalCandidate[] = [];
        const usedIndexes = new Set<number>();

        for (const item of parsed.selected) {
          if (usedIndexes.has(item.index)) continue;
          const base = byIndex.get(item.index);
          if (!base) continue;
          usedIndexes.add(item.index);

          const cleanNote = sanitizeSecondPersonHook(
            item.personalizationNote || '',
            base.businessName,
            base.personalizationNote
          );
          const cleanArea = stripEmDashes(item.serviceArea || base.serviceArea).slice(0, 160);
          const cleanScore = Math.max(
            1,
            Math.min(100, Math.round(Number(item.fitScore) || base.baseFitScore))
          );

          ranked.push({
            businessName: base.businessName,
            city: base.city,
            country: base.country,
            serviceArea: cleanArea || base.serviceArea,
            phoneDisplay: base.phoneDisplay,
            instagramHandle: base.instagramHandle,
            websiteUrl: base.websiteUrl,
            ratingScore: base.ratingScore,
            reviewCount: base.reviewCount,
            fitScore: cleanScore,
            fitSignals: base.fitSignals,
            hasInstantQuote: base.hasInstantQuote,
            personalizationNote:
              cleanNote.length >= 5 ? cleanNote : base.personalizationNote,
          });
        }

        if (ranked.length > 0) {
          console.log(`[Stage 3] Ranked ${ranked.length} candidates with ${model}.`);
          return ranked.slice(0, options.limit);
        }
      }
    } catch (err) {
      lastError = err;
      const errSnippet = (err instanceof Error ? err.message : String(err)).slice(0, 140);
      console.warn(`[Stage 3] ${model} failed (${errSnippet}). Trying next fallback...`);
    }
  }

  const errMsg = lastError instanceof Error ? lastError.message : String(lastError);
  console.warn(
    `[Stage 3 Warning] Gemini call fell back to deterministic Stage 2 scoring (${errMsg.slice(0, 180)}).`
  );
  if (/401|403|api[_ ]?key|unauthenticated|permission/i.test(errMsg)) {
    console.warn(
      'Tip: Check GEMINI_API_KEY in .env (get or refresh a Google AI Studio key at https://aistudio.google.com/apikey).'
    );
  }

  return deterministicTop.map((c) => ({
    businessName: c.businessName,
    city: c.city,
    country: c.country,
    serviceArea: c.serviceArea,
    phoneDisplay: c.phoneDisplay,
    instagramHandle: c.instagramHandle,
    websiteUrl: c.websiteUrl,
    ratingScore: c.ratingScore,
    reviewCount: c.reviewCount,
    fitScore: c.baseFitScore,
    fitSignals: c.fitSignals,
    hasInstantQuote: c.hasInstantQuote,
    personalizationNote: c.personalizationNote,
  }));
}

function sqlQuote(value: string): string {
  return `'${value.replace(/'/g, "''")}'`;
}

function isLocalTargetUrl(rawUrl: string): boolean {
  try {
    const host = new URL(rawUrl).hostname.toLowerCase();
    return host === 'localhost' || host === '127.0.0.1' || host === '::1';
  } catch {
    return false;
  }
}

async function fetchExistingProspectKeys(city: string): Promise<{
  brandKeys: Set<string>;
  phoneKeys: Set<string>;
}> {
  const brandKeys = new Set<string>();
  const phoneKeys = new Set<string>();
  const configuredUrl = (process.env.QUOTES_DOCK_URL || 'http://localhost:4321').replace(
    /\/+$/,
    ''
  );
  const studioKey = process.env.ADMIN_STUDIO_KEY?.trim() || '';
  try {
    const res = await fetch(`${configuredUrl}/api/prospects`, {
      headers: studioKey ? { 'x-studio-key': studioKey } : undefined,
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) return { brandKeys, phoneKeys };
    const data = (await res.json().catch(() => null)) as {
      ok?: boolean;
      prospects?: Array<{ businessName: string; city: string; phoneDisplay: string }>;
    } | null;
    if (data?.ok && Array.isArray(data.prospects)) {
      for (const p of data.prospects) {
        const bk = extractCoreBrandKey(p.businessName, p.city || city);
        const pk = normalizePhoneKey(p.phoneDisplay || '');
        if (bk) brandKeys.add(bk);
        if (pk) phoneKeys.add(pk);
      }
    }
  } catch {
    // Server offline or unreachable; proceed without live prospect dedupe
  }
  return { brandKeys, phoneKeys };
}

async function persistCandidates(
  candidates: FinalCandidate[],
  replaceCity: boolean
): Promise<'api' | 'wrangler'> {
  const configuredUrl = (process.env.QUOTES_DOCK_URL || 'http://localhost:4321').replace(
    /\/+$/,
    ''
  );
  const studioKey = process.env.ADMIN_STUDIO_KEY?.trim() || '';
  const isRemote = !isLocalTargetUrl(configuredUrl);

  if (isRemote) {
    if (!studioKey) {
      throw new Error(
        `Missing ADMIN_STUDIO_KEY in .env for remote target ${configuredUrl}. Paste your production ADMIN_STUDIO_KEY into .env so scout uploads directly to live Studio instead of local SQLite.`
      );
    }

    const response = await fetch(`${configuredUrl}/api/candidates`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-studio-key': studioKey,
      },
      body: JSON.stringify({ candidates, replaceCity }),
      signal: AbortSignal.timeout(10000),
    });

    const data = (await response.json().catch(() => null)) as {
      ok?: boolean;
      error?: string;
    } | null;
    if (!response.ok || !data?.ok) {
      throw new Error(
        `Remote ${configuredUrl}/api/candidates rejected scout upload (HTTP ${response.status}: ${data?.error || 'Check ADMIN_STUDIO_KEY in .env'}).`
      );
    }

    console.log(`[Stage 4] Saved ${candidates.length} candidates via ${configuredUrl}/api/candidates`);
    return 'api';
  }

  const urlsToTry = [configuredUrl];
  if (configuredUrl === 'http://localhost:4321') {
    urlsToTry.push('http://localhost:4322');
  }

  for (const baseUrl of urlsToTry) {
    try {
      const response = await fetch(`${baseUrl}/api/candidates`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(studioKey ? { 'x-studio-key': studioKey } : {}),
        },
        body: JSON.stringify({ candidates, replaceCity }),
        signal: AbortSignal.timeout(6000),
      });

      if (response.ok) {
        const data = (await response.json().catch(() => null)) as { ok?: boolean } | null;
        if (data?.ok) {
          console.log(`[Stage 4] Saved ${candidates.length} candidates via ${baseUrl}/api/candidates`);
          return 'api';
        }
      }
    } catch {
      // Dev server not running on this port: continue to next option or Wrangler D1 fallback
    }
  }

  console.log(
    '[Stage 4] Local Astro server not running. Persisting directly to local D1 via wrangler...'
  );

  const wranglerDir = path.resolve(process.cwd(), '.wrangler');
  fs.mkdirSync(wranglerDir, { recursive: true });
  const sqlFile = path.join(wranglerDir, 'tmp-scout-upsert.sql');
  const nowIso = new Date().toISOString();

  const statements: string[] = [
    `CREATE TABLE IF NOT EXISTS lead_candidates (
      id TEXT PRIMARY KEY NOT NULL,
      dedupe_key TEXT NOT NULL UNIQUE,
      business_name TEXT NOT NULL,
      city TEXT NOT NULL,
      country TEXT NOT NULL DEFAULT 'US',
      service_area TEXT NOT NULL,
      phone_display TEXT NOT NULL DEFAULT '',
      instagram_handle TEXT NOT NULL,
      website_url TEXT NOT NULL DEFAULT '',
      rating_score TEXT NOT NULL DEFAULT '4.9',
      review_count INTEGER NOT NULL DEFAULT 35,
      fit_score INTEGER NOT NULL DEFAULT 75,
      fit_signals_json TEXT NOT NULL DEFAULT '[]',
      has_instant_quote INTEGER NOT NULL DEFAULT 0,
      personalization_note TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'new',
      scouted_at TEXT NOT NULL
    );`,
    `CREATE UNIQUE INDEX IF NOT EXISTS idx_lead_candidates_dedupe ON lead_candidates (dedupe_key);`,
  ];

  if (replaceCity) {
    const distinctCities = Array.from(
      new Set(candidates.map((c) => c.city.trim()).filter(Boolean))
    );
    for (const city of distinctCities) {
      statements.push(
        `DELETE FROM lead_candidates WHERE lower(city) = lower(${sqlQuote(city)}) AND status = 'new';`
      );
    }
  }

  for (const item of candidates) {
    const id = `cand_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;
    const dedupeKey = buildCandidateDedupeKey(item.businessName, item.city);
    const normalizedHandle = item.instagramHandle.trim()
      ? normalizeInstagramHandle(item.instagramHandle)
      : '';
    const signalsJson = JSON.stringify(item.fitSignals);
    const hasInstantInt = item.hasInstantQuote ? 1 : 0;

    statements.push(
      `INSERT INTO lead_candidates (
        id, dedupe_key, business_name, city, country, service_area,
        phone_display, instagram_handle, website_url, rating_score, review_count,
        fit_score, fit_signals_json, has_instant_quote, personalization_note, status, scouted_at
      ) VALUES (
        ${sqlQuote(id)}, ${sqlQuote(dedupeKey)}, ${sqlQuote(item.businessName)}, ${sqlQuote(item.city)}, ${sqlQuote(item.country)}, ${sqlQuote(item.serviceArea)},
        ${sqlQuote(item.phoneDisplay)}, ${sqlQuote(normalizedHandle)}, ${sqlQuote(item.websiteUrl)}, ${sqlQuote(item.ratingScore)}, ${Math.round(item.reviewCount)},
        ${Math.round(item.fitScore)}, ${sqlQuote(signalsJson)}, ${hasInstantInt}, ${sqlQuote(item.personalizationNote)}, 'new', ${sqlQuote(nowIso)}
      )
      ON CONFLICT(dedupe_key) DO UPDATE SET
        business_name = excluded.business_name,
        city = excluded.city,
        country = excluded.country,
        service_area = excluded.service_area,
        phone_display = excluded.phone_display,
        instagram_handle = excluded.instagram_handle,
        website_url = excluded.website_url,
        rating_score = excluded.rating_score,
        review_count = excluded.review_count,
        fit_score = excluded.fit_score,
        fit_signals_json = excluded.fit_signals_json,
        has_instant_quote = excluded.has_instant_quote,
        personalization_note = excluded.personalization_note,
        scouted_at = excluded.scouted_at,
        status = CASE WHEN lead_candidates.status = 'promoted' THEN 'promoted' ELSE 'new' END;`
    );
  }

  try {
    fs.writeFileSync(sqlFile, statements.join('\n'), 'utf8');
    const result = spawnSync(
      'npx',
      ['wrangler', 'd1', 'execute', 'quotes-dock-db', '--local', '--file', sqlFile],
      {
        stdio: 'inherit',
        shell: true,
      }
    );
    if (result.status !== 0) {
      throw new Error(`wrangler d1 execute exited with code ${result.status}`);
    }
    return 'wrangler';
  } finally {
    if (fs.existsSync(sqlFile)) {
      fs.unlinkSync(sqlFile);
    }
  }
}

function printSummaryTable(candidates: FinalCandidate[]): void {
  console.log('\n=== QuotesDock No-Website / Social-Only Scout Results ===');
  const rows = candidates.map((c, idx) => ({
    Rank: idx + 1,
    Business: c.businessName,
    Fit: `${c.fitScore}%`,
    Handle: c.instagramHandle || 'Unverified (Phone Only)',
    Phone: c.phoneDisplay || 'DM Only',
    Signals: c.fitSignals.join(', '),
  }));
  console.table(rows);
  candidates.forEach((c, idx) => {
    console.log(
      `#${idx + 1} ${c.businessName} (${c.fitScore}% Fit) [${c.instagramHandle || 'Phone Only'}]`
    );
    console.log(`   Link: ${c.websiteUrl || 'No Website Listed (Maps/Phone Only)'}`);
    console.log(`   Area: ${c.serviceArea}`);
    console.log(`   Note: ${c.personalizationNote}`);
  });
}

async function main(): Promise<void> {
  loadLocalEnv();
  const options = parseCliArgs(process.argv.slice(2));
  const serperApiKey = process.env.SERPER_API_KEY?.trim() || '';
  const geminiApiKey = process.env.GEMINI_API_KEY?.trim() || '';

  if (!serperApiKey) {
    console.error('Missing SERPER_API_KEY in .env or environment.');
    process.exit(1);
  }

  const configuredUrl = (process.env.QUOTES_DOCK_URL || 'http://localhost:4321').replace(
    /\/+$/,
    ''
  );
  const studioKey = process.env.ADMIN_STUDIO_KEY?.trim() || '';
  if (!options.dryRun && !isLocalTargetUrl(configuredUrl) && !studioKey) {
    console.error(
      `Missing ADMIN_STUDIO_KEY in .env for remote target ${configuredUrl}. Paste your production ADMIN_STUDIO_KEY into .env so scout can upload candidates directly to live Studio.`
    );
    process.exit(1);
  }

  const { leads, knownWebsiteBrandKeys, knownWebsitePhones } =
    await discoverCandidates(options, serperApiKey);
  if (leads.length === 0) {
    console.log(`No no-website detailing candidates found for "${options.city}".`);
    return;
  }

  const existingProspects = await fetchExistingProspectKeys(options.city);
  const filteredLeads = leads.filter((lead) => {
    const alreadyPitched =
      (lead.coreBrandKey && existingProspects.brandKeys.has(lead.coreBrandKey)) ||
      (lead.phoneKey && existingProspects.phoneKeys.has(lead.phoneKey));
    if (alreadyPitched) {
      console.log(`  [-] Skipping ${lead.businessName}: already exists in prospects`);
      return false;
    }
    return true;
  });

  if (filteredLeads.length === 0) {
    console.log(`All discovered candidates for "${options.city}" already exist in prospects.`);
    return;
  }

  console.log(
    `[Stage 2] Running Google cross-checks on up to ${filteredLeads.length} candidates (concurrency=3) to eliminate hidden websites...`
  );
  const inspectedList: InspectedCandidate[] = [];
  const targetPoolSize = Math.max(options.limit + 2, 7);
  const CONCURRENCY = 3;

  for (let i = 0; i < filteredLeads.length; i += CONCURRENCY) {
    if (inspectedList.length >= targetPoolSize) break;
    const batch = filteredLeads.slice(i, i + CONCURRENCY);
    const results = await Promise.all(
      batch.map((lead, offset) =>
        inspectCandidateWithCrossCheck(
          lead,
          i + offset,
          options,
          serperApiKey,
          knownWebsiteBrandKeys,
          knownWebsitePhones
        )
      )
    );
    for (const inspected of results) {
      if (inspected && inspectedList.length < targetPoolSize) {
        inspectedList.push(inspected);
      }
    }
  }

  if (inspectedList.length === 0) {
    console.log('All discovered candidates were disqualified (active websites detected).');
    return;
  }

  const topCandidates = await rankWithGeminiOrFallback(
    inspectedList,
    options,
    geminiApiKey
  );

  if (options.dryRun) {
    console.log('[Stage 4] --dry-run enabled: skipping Studio/D1 upload.');
  } else {
    await persistCandidates(topCandidates, options.replaceCity);
  }
  printSummaryTable(topCandidates);
}

main().catch((err) => {
  console.error('Scout CLI failed:', err);
  process.exit(1);
});
