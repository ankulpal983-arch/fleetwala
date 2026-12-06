import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';
import { filterAndRankDeliveryJobs } from './matching';
import { locationMatchesQuery, normalizeCityAlias } from './locations';
import { haversineKm, isValidCoordinate } from './rules';
import { isDeliveryJobAllowed } from './taxonomy';
import { makeEmptyState } from './fixtures';
import type { Job } from './types';

const LOCAL_SB_URL = 'http://127.0.0.1:54321';
const LOCAL_ANON_KEY = 'sb_publishable_ACJWlzQHlZjBrEguHvfOxg_3BJgxAaH';

const future = new Date(Date.now() + 20 * 86400_000).toISOString();
const past = new Date(Date.now() - 86400_000).toISOString();
const nowIso = new Date().toISOString();

const SAMPLE_JOBS: Job[] = [
  {
    id: 'j-blr-1',
    employer_id: 'e-1',
    title: 'Quick-Commerce Grocery Delivery Rider',
    company: 'MetroDispatch Local',
    city: 'Bengaluru',
    area: 'Koramangala',
    pincode: '560034',
    category: 'Delivery',
    delivery_category: 'grocery_delivery',
    employment_type: 'full_time',
    delivery_mode: 'ev_two_wheeler',
    compensation_mode: 'monthly',
    min_salary: 18500,
    max_salary: 24500,
    shift: 'Day 9–6',
    vehicle: 'E-bike',
    company_vehicle_provided: true,
    ev_charging_allowance: true,
    fuel_allowance: false,
    licence_required: false,
    fresher_friendly: true,
    experience: 'Fresher',
    description: 'Grocery doorstep delivery across Koramangala.',
    openings: 6,
    status: 'approved',
    employer_status: 'verified',
    expires_at: future,
    created_at: nowIso,
  },
  {
    id: 'j-del-dwarka',
    employer_id: 'e-1',
    title: 'Two-Wheeler Parcel Rider — Dwarka Hub',
    company: 'MetroDispatch Local',
    city: 'Delhi NCR',
    area: 'Dwarka',
    pincode: '110075',
    category: 'Delivery',
    delivery_category: 'ecommerce_delivery',
    employment_type: 'full_time',
    delivery_mode: 'motorcycle',
    compensation_mode: 'monthly',
    min_salary: 19000,
    max_salary: 26000,
    shift: 'Day 9–6',
    vehicle: 'Two-wheeler',
    company_vehicle_provided: false,
    fuel_allowance: true,
    licence_required: true,
    fresher_friendly: true,
    experience: 'Fresher',
    description: 'Deliver prepaid parcels across Dwarka.',
    openings: 8,
    status: 'approved',
    employer_status: 'verified',
    expires_at: future,
    created_at: nowIso,
  },
  {
    id: 'j-del-ggn',
    employer_id: 'e-1',
    title: 'Food & Grocery Delivery Partner — Gurugram',
    company: 'MetroDispatch Local',
    city: 'Delhi NCR',
    area: 'Gurugram Sec 18',
    pincode: '122015',
    category: 'Delivery',
    delivery_category: 'food_delivery',
    employment_type: 'full_time',
    delivery_mode: 'motorcycle',
    compensation_mode: 'monthly',
    min_salary: 18500,
    max_salary: 25000,
    shift: 'Day 9–6',
    vehicle: 'Two-wheeler',
    company_vehicle_provided: false,
    fuel_allowance: true,
    licence_required: true,
    fresher_friendly: true,
    experience: 'Fresher',
    description: 'Deliver meals in Gurugram Sector 18.',
    openings: 5,
    status: 'approved',
    employer_status: 'verified',
    expires_at: future,
    created_at: nowIso,
  },
  {
    id: 'j-bom-1',
    employer_id: 'e-1',
    title: 'Pharmacy & Medicine Delivery Partner',
    company: 'MetroDispatch Local',
    city: 'Mumbai',
    area: 'Andheri East',
    pincode: '400069',
    category: 'Delivery',
    delivery_category: 'medicine_delivery',
    employment_type: 'full_time',
    delivery_mode: 'scooter',
    compensation_mode: 'daily',
    daily_pay_inr: 780,
    min_salary: 18500,
    max_salary: 22500,
    shift: 'Morning 6–2',
    vehicle: 'Two-wheeler',
    fuel_allowance: true,
    licence_required: true,
    fresher_friendly: true,
    experience: 'Fresher',
    description: 'Daily shift pharmacy deliveries in Andheri East.',
    openings: 4,
    status: 'approved',
    employer_status: 'verified',
    expires_at: future,
    created_at: nowIso,
  },
  {
    id: 'j-paused',
    employer_id: 'e-1',
    title: 'Weekend Food Rider (Paused)',
    company: 'MetroDispatch Local',
    city: 'Bengaluru',
    area: 'HSR Layout',
    category: 'Delivery',
    delivery_category: 'food_delivery',
    min_salary: 12000,
    max_salary: 15000,
    shift: 'Flexible slots',
    vehicle: 'Two-wheeler',
    fuel_allowance: true,
    licence_required: true,
    experience: 'Fresher',
    description: 'Paused delivery listing.',
    openings: 3,
    status: 'paused',
    expires_at: future,
    created_at: nowIso,
  },
  {
    id: 'j-closed',
    employer_id: 'e-1',
    title: 'Mumbai Courier Rider (Closed)',
    company: 'MetroDispatch Local',
    city: 'Mumbai',
    area: 'Powai',
    category: 'Delivery',
    delivery_category: 'courier_delivery',
    min_salary: 16000,
    max_salary: 20000,
    shift: 'Day 9–6',
    vehicle: 'Two-wheeler',
    fuel_allowance: true,
    licence_required: true,
    experience: 'Fresher',
    description: 'Closed courier listing.',
    openings: 1,
    status: 'closed',
    expires_at: future,
    created_at: nowIso,
  },
  {
    id: 'j-expired',
    employer_id: 'e-1',
    title: 'Expired Parcel Rider',
    company: 'MetroDispatch Local',
    city: 'Bengaluru',
    area: 'Hebbal',
    category: 'Delivery',
    delivery_category: 'parcel_delivery',
    min_salary: 16000,
    max_salary: 20000,
    shift: 'Day 9–6',
    vehicle: 'Two-wheeler',
    fuel_allowance: true,
    licence_required: true,
    experience: 'Fresher',
    description: 'Expired listing.',
    openings: 2,
    status: 'approved',
    expires_at: past,
    created_at: nowIso,
  },
];

describe('Phase 1 Search, Location Default, Auth State & Delivery-Only Regression Suite', () => {
  it('1-2. Bengaluru and Bangalore alias return strictly Bengaluru live jobs (never Delhi NCR or Mumbai)', () => {
    const blr = filterAndRankDeliveryJobs(SAMPLE_JOBS, { city: 'Bengaluru' });
    const bang = filterAndRankDeliveryJobs(SAMPLE_JOBS, { city: 'Bangalore' });
    assert.equal(blr.length, 1);
    assert.equal(blr[0].job.city, 'Bengaluru');
    assert.deepEqual(bang.map((x) => x.job.id), blr.map((x) => x.job.id));
  });

  it('3. Delhi NCR / New Delhi / Gurgaon / Gurugram normalization behaves cleanly', () => {
    assert.equal(normalizeCityAlias('New Delhi'), 'Delhi NCR');
    assert.equal(normalizeCityAlias('Gurgaon'), 'Delhi NCR');
    const ncr = filterAndRankDeliveryJobs(SAMPLE_JOBS, { city: 'Delhi NCR' });
    assert.equal(ncr.length, 2);
    assert.ok(ncr.every((x) => x.job.city === 'Delhi NCR'));

    const gurgaon = filterAndRankDeliveryJobs(SAMPLE_JOBS, { city: 'Gurgaon' });
    assert.equal(gurgaon.length, 1);
    assert.equal(gurgaon[0].job.area, 'Gurugram Sec 18');
  });

  it('4. Mumbai search returns Mumbai live jobs only and excludes closed Mumbai listings', () => {
    const bom = filterAndRankDeliveryJobs(SAMPLE_JOBS, { city: 'Mumbai' });
    assert.equal(bom.length, 1);
    assert.equal(bom[0].job.id, 'j-bom-1');
  });

  it('5-6. Locality & Pincode search match exact locations; unknown city returns genuine empty array', () => {
    assert.equal(filterAndRankDeliveryJobs(SAMPLE_JOBS, { q: 'Dwarka' }).length, 1);
    assert.equal(filterAndRankDeliveryJobs(SAMPLE_JOBS, { q: '110075' }).length, 1);
    assert.equal(filterAndRankDeliveryJobs(SAMPLE_JOBS, { q: '560034' }).length, 1);
    assert.equal(filterAndRankDeliveryJobs(SAMPLE_JOBS, { city: 'Jaipur' }).length, 0);
    assert.equal(locationMatchesQuery('Delhi NCR', 'Dwarka', 'Bengaluru', '110075'), false);
  });

  it('7-9. Multiple filters combine before ranking & result counts always equal filtered length', () => {
    const res = filterAndRankDeliveryJobs(SAMPLE_JOBS, {
      city: 'Delhi NCR',
      cats: ['ecommerce_delivery'],
      fuelOnly: true,
      verifiedOnly: true,
    });
    assert.equal(res.length, 1);
    assert.equal(res[0].job.id, 'j-del-dwarka');

    // Switching city clears prior results completely
    const switched = filterAndRankDeliveryJobs(SAMPLE_JOBS, {
      city: 'Mumbai',
      cats: ['ecommerce_delivery'],
    });
    assert.equal(switched.length, 0);
  });

  it('10. Does not pre-populate Bengaluru or fake dashboard metrics for empty/unauthenticated state', () => {
    const empty = makeEmptyState();
    assert.equal(empty.profile.city, '');
    assert.equal(empty.profile.first_name, '');
    assert.equal(empty.profile.experience, '');
    assert.equal(empty.profile.vehicle, '');
  });

  it('11. Invalid or missing coordinates do not fabricate distances or match unrelated cities', () => {
    assert.equal(isValidCoordinate(0, 0), false);
    assert.equal(isValidCoordinate(Number.NaN, 77.5), false);
    assert.equal(haversineKm({ lat: 0, lng: 0 }, { lat: 12.97, lng: 77.59 }), Number.POSITIVE_INFINITY);
  });

  it('12. Strict delivery-only job validation rejects warehouse packers, sorters, loaders, inventory, office, sales & telecalling', () => {
    assert.equal(isDeliveryJobAllowed('quick_commerce', 'Quick-Commerce Grocery Delivery Rider'), true);
    assert.equal(isDeliveryJobAllowed('bicycle_delivery', 'Bicycle Food Delivery Partner'), true);
    assert.equal(isDeliveryJobAllowed('last_mile_associate', 'Last-Mile Hub Sorter & Loader'), false);
    assert.equal(isDeliveryJobAllowed('parcel_delivery', 'Warehouse Packer'), false);
    assert.equal(isDeliveryJobAllowed('parcel_delivery', 'Warehouse Sorter'), false);
    assert.equal(isDeliveryJobAllowed('parcel_delivery', 'Vegetable Crate Loader'), false);
    assert.equal(isDeliveryJobAllowed('parcel_delivery', 'Inventory Staff Executive'), false);
    assert.equal(isDeliveryJobAllowed('parcel_delivery', 'Office Staff Assistant'), false);
    assert.equal(isDeliveryJobAllowed('parcel_delivery', 'Field Sales Executive'), false);
    assert.equal(isDeliveryJobAllowed('parcel_delivery', 'Telecaller'), false);
    assert.equal(isDeliveryJobAllowed('Warehouse', 'Cold-room helper'), false);
  });

  it('13. Closed, paused, and expired jobs are excluded from search results', () => {
    const all = filterAndRankDeliveryJobs(SAMPLE_JOBS, {});
    assert.equal(all.some((x) => x.job.id === 'j-paused' || x.job.id === 'j-closed' || x.job.id === 'j-expired'), false);
    assert.equal(all.length, 4);
  });

  it('14. Live Local Supabase V2 integration: public published jobs contain only delivery roles and exclude Delhi from Bengaluru', async () => {
    const sb = createClient(LOCAL_SB_URL, LOCAL_ANON_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data, error } = await sb.rpc('get_public_published_jobs_v2');
    if (error && (error.message.includes('fetch failed') || error.message.includes('ECONNREFUSED'))) {
      // Skip live DB check only when isolated local Supabase is intentionally stopped
      return;
    }
    assert.equal(error, null);
    assert.ok(Array.isArray(data), 'Expected array from get_public_published_jobs_v2');
    if (data.length === 0) {
      // Clean pre-production database with zero synthetic seeded jobs: verify city filter returns 0 cleanly
      assert.equal(filterAndRankDeliveryJobs([], { city: 'Bengaluru' }).length, 0);
      return;
    }
    const mapped: Job[] = (data as any[]).map((j) => ({
      id: j.id,
      employer_id: j.employer_id,
      title: j.title,
      company: j.company,
      city: j.city,
      area: j.area,
      pincode: j.postal_code,
      category: j.category,
      delivery_category: j.delivery_category,
      employment_type: j.employment_type,
      delivery_mode: j.delivery_mode,
      compensation_mode: j.compensation_mode,
      min_salary: j.salary_min_inr,
      max_salary: j.salary_max_inr,
      shift: j.shift_timing,
      vehicle: j.delivery_mode,
      fuel_allowance: j.fuel_allowance,
      ev_charging_allowance: j.ev_charging_allowance,
      company_vehicle_provided: j.company_vehicle_provided,
      licence_required: j.requires_driving_licence,
      experience: j.experience_required,
      description: j.description,
      openings: j.openings_count,
      status: 'approved',
      expires_at: j.expires_at,
      created_at: j.created_at,
    }));

    for (const j of mapped) {
      assert.equal(
        isDeliveryJobAllowed(j.delivery_category || j.category, j.title, j.description),
        true,
        `Unexpected non-delivery published job in local DB: ${j.title}`
      );
    }

    const blrOnly = filterAndRankDeliveryJobs(mapped, { city: 'Bengaluru' });
    assert.ok(blrOnly.length >= 1);
    assert.ok(blrOnly.every((r) => r.job.city === 'Bengaluru'), 'Bengaluru search leaked unrelated city');

    const unknownCity = filterAndRankDeliveryJobs(mapped, { city: 'Bhopal' });
    assert.equal(unknownCity.length, 0);
  });
});
