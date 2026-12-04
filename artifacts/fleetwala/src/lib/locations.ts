/**
 * FleetWala 2.0 Pan-India Location Catalog & Alias Resolution
 * Supports states, cities, normalized aliases (Delhi/New Delhi/Delhi NCR,
 * Gurugram/Gurgaon, Bengaluru/Bangalore), localities, and 6-digit Indian pincodes.
 * Never fabricates residential worker coordinates.
 */

export interface CityLocationSpec {
  state: string;
  city: string;
  aliases: string[];
  localities: string[];
  centroid: { lat: number; lng: number };
}

export const INDIA_LOCATIONS: CityLocationSpec[] = [
  {
    state: 'Delhi NCR',
    city: 'Delhi NCR',
    aliases: ['delhi', 'new delhi', 'delhi ncr', 'ncr', 'noida', 'gurugram', 'gurgaon', 'faridabad', 'ghaziabad'],
    localities: ['Dwarka', 'Okhla', 'Gurugram Sec 18', 'Noida Sec 63', 'Saket', 'Rohini', 'Janakpuri', 'Lajpat Nagar', 'Faridabad NIT', 'Indirapuram', 'Kundli'],
    centroid: { lat: 28.6139, lng: 77.209 },
  },
  {
    state: 'Karnataka',
    city: 'Bengaluru',
    aliases: ['bengaluru', 'bangalore', 'blr'],
    localities: ['Koramangala', 'HSR Layout', 'Whitefield', 'Yeshwanthpur', 'Electronic City', 'Hebbal', 'Indiranagar', 'Marathahalli', 'Yelahanka'],
    centroid: { lat: 12.9716, lng: 77.5946 },
  },
  {
    state: 'Maharashtra',
    city: 'Mumbai',
    aliases: ['mumbai', 'bombay', 'navi mumbai', 'thane'],
    localities: ['Andheri East', 'Bhiwandi', 'Powai', 'Kurla', 'Thane West', 'Vashi', 'Bandra', 'Malad West', 'Chembur'],
    centroid: { lat: 19.076, lng: 72.8777 },
  },
  {
    state: 'Telangana',
    city: 'Hyderabad',
    aliases: ['hyderabad', 'secunderabad', 'hyd'],
    localities: ['Gachibowli', 'Kukatpally', 'Shamshabad', 'Madhapur', 'Uppal', 'Banjara Hills', 'LB Nagar', 'Miyapur'],
    centroid: { lat: 17.385, lng: 78.4867 },
  },
  {
    state: 'Maharashtra',
    city: 'Pune',
    aliases: ['pune', 'pcmc', 'pimpri'],
    localities: ['Hinjawadi', 'Chakan', 'Kharadi', 'Wakad', 'Hadapsar', 'Viman Nagar', 'Baner', 'Pimpri'],
    centroid: { lat: 18.5204, lng: 73.8567 },
  },
  {
    state: 'Tamil Nadu',
    city: 'Chennai',
    aliases: ['chennai', 'madras'],
    localities: ['Guindy', 'Sriperumbudur', 'Velachery', 'Ambattur', 'T Nagar', 'OMR Sholinganallur', 'Anna Nagar', 'Porur'],
    centroid: { lat: 13.0827, lng: 80.2707 },
  },
  {
    state: 'West Bengal',
    city: 'Kolkata',
    aliases: ['kolkata', 'calcutta', 'howrah', 'salt lake'],
    localities: ['Salt Lake Sec V', 'New Town', 'Howrah', 'Park Street', 'Ballygunge', 'Behala', 'Dum Dum'],
    centroid: { lat: 22.5726, lng: 88.3639 },
  },
  {
    state: 'Gujarat',
    city: 'Ahmedabad',
    aliases: ['ahmedabad', 'amdavad'],
    localities: ['SG Highway', 'Satellite', 'Naroda', 'Maninagar', 'Prahlad Nagar', 'Bopal', 'Vastrapur'],
    centroid: { lat: 23.0225, lng: 72.5714 },
  },
  {
    state: 'Rajasthan',
    city: 'Jaipur',
    aliases: ['jaipur'],
    localities: ['Malviya Nagar', 'Vaishali Nagar', 'Mansarovar', 'Sitapura Industrial Area', 'Raja Park', 'VKI Area'],
    centroid: { lat: 26.9124, lng: 75.7873 },
  },
  {
    state: 'Uttar Pradesh',
    city: 'Lucknow',
    aliases: ['lucknow'],
    localities: ['Gomti Nagar', 'Alambagh', 'Hazratganj', 'Indira Nagar', 'Chinhat'],
    centroid: { lat: 26.8467, lng: 80.9462 },
  },
  {
    state: 'Gujarat',
    city: 'Surat',
    aliases: ['surat'],
    localities: ['Vesu', 'Adajan', 'Varachha', 'Katargam', 'Udhna'],
    centroid: { lat: 21.1702, lng: 72.8311 },
  },
  {
    state: 'Punjab / Chandigarh',
    city: 'Chandigarh',
    aliases: ['chandigarh', 'mohali', 'panchkula', 'tricity'],
    localities: ['Sector 17', 'Industrial Area Phase 1', 'Mohali Phase 7', 'Zirakpur', 'Panchkula Sec 5'],
    centroid: { lat: 30.7333, lng: 76.7794 },
  },
  {
    state: 'Kerala',
    city: 'Kochi',
    aliases: ['kochi', 'ernakulam', 'cochin'],
    localities: ['Edappally', 'Kakkanad', 'Aluva', 'Vyttila', 'MG Road'],
    centroid: { lat: 9.9312, lng: 76.2673 },
  },
  {
    state: 'Madhya Pradesh',
    city: 'Indore',
    aliases: ['indore'],
    localities: ['Vijay Nagar', 'Palasia', 'Bhawarkuan', 'Dewas Naka', 'Rajendra Nagar'],
    centroid: { lat: 22.7196, lng: 75.8577 },
  },
];

export const ALL_STATES = Array.from(new Set(INDIA_LOCATIONS.map((c) => c.state)));
export const ALL_CITIES = INDIA_LOCATIONS.map((c) => c.city);

export const INDIA_CENTROIDS: Record<string, { lat: number; lng: number }> = Object.fromEntries(
  INDIA_LOCATIONS.map((c) => [c.city, c.centroid])
);

const LOCALITY_ALIASES: Record<string, string> = {
  gurgaon: 'Gurugram',
  'gurgaon sec 18': 'Gurugram Sec 18',
  bangalore: 'Bengaluru',
  'new delhi': 'Delhi NCR',
};

const NCR_REGION_QUERIES = new Set(['delhi', 'new delhi', 'delhi ncr', 'ncr']);
const NCR_SUBHUB_PATTERNS: Record<string, RegExp> = {
  gurugram: /\b(gurugram|gurgaon)\b/i,
  gurgaon: /\b(gurugram|gurgaon)\b/i,
  noida: /\bnoida\b/i,
  faridabad: /\bfaridabad\b/i,
  ghaziabad: /\bghaziabad\b/i,
  dwarka: /\bdwarka\b/i,
  janakpuri: /\bjanakpuri\b/i,
  okhla: /\bokhla\b/i,
  rohini: /\brohini\b/i,
};

export const ANON_LOCATION_STORAGE_KEY = 'fleetwala.anon_location.v2';

export interface SavedLocationSelection {
  city: string;
  area?: string;
}

export function normalizeCityAlias(input?: string | null): string {
  const raw = (input ?? '').trim();
  if (!raw) return '';
  const lower = raw.toLowerCase();
  for (const spec of INDIA_LOCATIONS) {
    if (spec.city.toLowerCase() === lower || spec.aliases.includes(lower)) {
      return spec.city;
    }
  }
  return raw;
}

export function normalizeLocalityName(input?: string | null): string {
  const raw = (input ?? '').trim().replace(/\s+/g, ' ');
  if (!raw) return '';
  return LOCALITY_ALIASES[raw.toLowerCase()] ?? raw;
}

export function getStateForCity(city?: string | null): string {
  const canonical = normalizeCityAlias(city);
  return INDIA_LOCATIONS.find((c) => c.city === canonical)?.state ?? 'India';
}

export function getLocalitiesForCity(city?: string | null): string[] {
  const canonical = normalizeCityAlias(city);
  return INDIA_LOCATIONS.find((c) => c.city === canonical)?.localities ?? [];
}

/** Matches city/locality/pincode queries strictly within the requested city/locality without bleeding across unrelated cities. */
export function locationMatchesQuery(
  targetCity: string,
  targetArea: string,
  query: string,
  targetPincode?: string | null
): boolean {
  const q = query.trim().toLowerCase();
  if (!q || q === 'all') return true;

  // Numeric Indian pincode search (exact 6-digit or >=3-digit prefix match strictly against real job pincode)
  if (/^\d{3,6}$/.test(q)) {
    const pin = (targetPincode ?? '').trim();
    if (!pin) return false;
    return q.length === 6 ? pin === q : pin.startsWith(q);
  }

  const normArea = normalizeLocalityName(targetArea).toLowerCase();
  const normTargetCity = normalizeCityAlias(targetCity).toLowerCase();
  const rawTargetCity = targetCity.trim().toLowerCase();
  const rawTargetArea = targetArea.trim().toLowerCase();

  // Specific NCR sub-hubs (e.g. Gurugram / Gurgaon / Noida) match only matching sub-hub areas/cities, never unrelated Dwarka/Okhla jobs
  const subHubRx = NCR_SUBHUB_PATTERNS[q];
  if (subHubRx) {
    return subHubRx.test(rawTargetCity) || subHubRx.test(normArea) || subHubRx.test(rawTargetArea);
  }

  // Region-level query ('delhi', 'new delhi', 'delhi ncr', 'ncr') matches any job inside Delhi NCR
  if (NCR_REGION_QUERIES.has(q)) {
    return normTargetCity === 'delhi ncr';
  }

  const canonicalQueryCity = normalizeCityAlias(q).toLowerCase();
  if (INDIA_LOCATIONS.some((spec) => spec.city.toLowerCase() === canonicalQueryCity)) {
    return normTargetCity === canonicalQueryCity || normArea.includes(q) || rawTargetArea.includes(q);
  }

  const normalizedQueryLocality = normalizeLocalityName(q).toLowerCase();
  return (
    normArea.includes(normalizedQueryLocality) ||
    rawTargetArea.includes(q) ||
    rawTargetCity.includes(q)
  );
}

export function loadSavedAnonLocation(): SavedLocationSelection | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(ANON_LOCATION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SavedLocationSelection>;
    if (!parsed || typeof parsed.city !== 'string' || !parsed.city.trim()) return null;
    const city = parsed.city.trim();
    if (city === 'All' || !ALL_CITIES.includes(normalizeCityAlias(city))) return null;
    return {
      city: normalizeCityAlias(city),
      area: typeof parsed.area === 'string' && parsed.area.trim() ? parsed.area.trim() : undefined,
    };
  } catch {
    return null;
  }
}

export function saveAnonLocation(loc: SavedLocationSelection | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (!loc || !loc.city.trim() || loc.city === 'All') {
      window.localStorage.removeItem(ANON_LOCATION_STORAGE_KEY);
      return;
    }
    window.localStorage.setItem(
      ANON_LOCATION_STORAGE_KEY,
      JSON.stringify({ city: normalizeCityAlias(loc.city), area: loc.area?.trim() || undefined })
    );
  } catch {
    // ignore storage errors
  }
}
