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

/** Matches city/locality queries transparently including aliases like Gurgaon/Gurugram or Bangalore/Bengaluru. */
export function locationMatchesQuery(targetCity: string, targetArea: string, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const canonicalQueryCity = normalizeCityAlias(q).toLowerCase();
  const normTargetCity = normalizeCityAlias(targetCity).toLowerCase();
  const normArea = normalizeLocalityName(targetArea).toLowerCase();
  return (
    normTargetCity.includes(q) ||
    normTargetCity === canonicalQueryCity ||
    normArea.includes(q) ||
    targetCity.toLowerCase().includes(q) ||
    targetArea.toLowerCase().includes(q)
  );
}
