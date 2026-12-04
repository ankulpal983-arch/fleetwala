/**
 * FleetWala 2.0 Deterministic Delivery Job Matching Engine
 * Weight model (100 points total):
 * - Location suitability: 30
 * - Vehicle compatibility: 25
 * - Delivery category preference: 15
 * - Employment & shift preference: 10
 * - Joining availability: 10
 * - Experience suitability: 10
 *
 * Mandatory eligibility rules (e.g. legal driving licence when required) ALWAYS gate eligibility
 * and are never masked behind a preference score. No AI claims; 100% transparent rule reasons.
 */

import {
  INDIA_CENTROIDS, getStateForCity, locationMatchesQuery, normalizeCityAlias, normalizeLocalityName,
} from './locations';
import {
  comparableMonthlyEstimate, deliveryCategoryLabel, mapLegacyCategoryToV2, normalizeDeliveryMode,
} from './taxonomy';
import { haversineKm, isLiveJob, isValidCoordinate } from './rules';
import type { Job, WorkerProfile } from './types';

export const MATCH_WEIGHTS = {
  location: 30,
  vehicle: 25,
  category: 15,
  shiftAndType: 10,
  availability: 10,
  experience: 10,
} as const;

export interface MatchResult {
  score: number;
  eligible: boolean;
  ineligibilityReasons: string[];
  reasons: string[];
}

function expYearsTier(exp?: string | null): number {
  const v = (exp ?? '').toLowerCase();
  if (v.includes('5+')) return 4;
  if (v.includes('3')) return 3;
  if (v.includes('1–3') || v.includes('1-3')) return 2;
  if (v.includes('0–1') || v.includes('0-1')) return 1;
  return 0; // fresher
}

export function evaluateJobMatch(worker: WorkerProfile, job: Job): MatchResult {
  const ineligibilityReasons: string[] = [];
  const reasons: string[] = [];

  // Mandatory legal gate: driving licence requirement cannot be overridden by score
  if (job.licence_required && worker.has_driving_licence === false) {
    ineligibilityReasons.push('Requires valid driving licence');
  }

  // 1. Location suitability (30 pts)
  let locScore = 0;
  const wCity = normalizeCityAlias(worker.city);
  const jCity = normalizeCityAlias(job.city);
  const wArea = normalizeLocalityName(worker.area).toLowerCase();
  const jArea = normalizeLocalityName(job.area).toLowerCase();

  if (wCity && jCity && wCity === jCity) {
    locScore += 18;
    if (wArea && jArea && (wArea === jArea || jArea.includes(wArea) || wArea.includes(jArea))) {
      locScore += 12;
      reasons.push('Within preferred area');
    } else if (worker.willing_nearby_areas !== false) {
      locScore += 7;
      reasons.push(`Same city hub (${jCity})`);
    }
  } else if (wCity && jCity && getStateForCity(wCity) === getStateForCity(jCity)) {
    locScore += 8;
  }

  // 2. Vehicle compatibility (25 pts)
  let vehScore = 0;
  const jobMode = normalizeDeliveryMode(job.delivery_mode ?? job.vehicle);
  const workerMode = normalizeDeliveryMode(worker.vehicle);
  if (job.company_vehicle_provided || job.vehicle.toLowerCase().includes('none') || jobMode === 'walking') {
    vehScore = 25;
    reasons.push(job.company_vehicle_provided ? 'Company vehicle available' : 'No personal vehicle needed');
  } else if (worker.own_vehicle && workerMode === jobMode) {
    vehScore = 25;
    reasons.push('Vehicle matches job requirement');
  } else if (
    worker.own_vehicle &&
    ((workerMode === 'motorcycle' && jobMode === 'scooter') ||
      (workerMode === 'scooter' && jobMode === 'motorcycle') ||
      (workerMode === 'ev_two_wheeler' && (jobMode === 'scooter' || jobMode === 'motorcycle')))
  ) {
    vehScore = 18;
    reasons.push('Compatible two-wheeler available');
  } else if (worker.own_vehicle) {
    vehScore = 8;
  }

  // 3. Delivery category preference (15 pts)
  let catScore = 0;
  const jobCat = job.delivery_category ?? mapLegacyCategoryToV2(job.category);
  const preferredCats = (worker.preferred_categories ?? []).map((c) => mapLegacyCategoryToV2(c));
  if (preferredCats.length === 0 || preferredCats.includes(jobCat)) {
    catScore = preferredCats.includes(jobCat) ? 15 : 8;
    if (preferredCats.includes(jobCat)) reasons.push('Matches delivery category');
  }

  // 4. Employment & shift preference (10 pts)
  let shiftScore = 0;
  const empMatch = !worker.employment_preference || !job.employment_type || worker.employment_preference === job.employment_type;
  const shiftMatch =
    !worker.shift_preference ||
    job.shift.toLowerCase().includes('flexible') ||
    job.shift.toLowerCase().includes(worker.shift_preference.toLowerCase().split(' ')[0]);
  if (empMatch) shiftScore += 5;
  if (shiftMatch) {
    shiftScore += 5;
    if (worker.shift_preference) reasons.push('Preferred shift matches');
  }

  // 5. Joining availability (10 pts)
  let availScore = 0;
  if (worker.available && (job.immediate_joining || worker.joining_availability === 'immediate')) {
    availScore = 10;
    if (job.immediate_joining) reasons.push('Immediate joining available');
  } else if (worker.available) {
    availScore = 7;
  }

  // 6. Experience suitability (10 pts)
  let expScore = 0;
  const reqTier = expYearsTier(job.experience_required ?? job.experience);
  const workerTier = expYearsTier(worker.experience);
  if (job.fresher_friendly !== false && reqTier === 0) {
    expScore = 10;
    reasons.push('Fresher accepted');
  } else if (workerTier >= reqTier) {
    expScore = 10;
    reasons.push('Experience meets requirement');
  } else if (workerTier + 1 === reqTier) {
    expScore = 4;
  }

  const rawScore = locScore + vehScore + catScore + shiftScore + availScore + expScore;
  const boundedScore = Math.max(0, Math.min(100, rawScore));

  return {
    score: ineligibilityReasons.length > 0 ? Math.min(boundedScore, 45) : boundedScore,
    eligible: ineligibilityReasons.length === 0,
    ineligibilityReasons,
    reasons: reasons.slice(0, 4),
  };
}

export type JobSortOrder = 'match' | 'newest' | 'salary' | 'expiring';

export interface JobSearchCriteria {
  q?: string;
  city?: string;
  area?: string;
  cats?: string[];
  empType?: string;
  deliveryMode?: string;
  payMode?: string;
  fresherOnly?: boolean;
  companyVehicleOnly?: boolean;
  fuelOnly?: boolean;
  noLicence?: boolean;
  verifiedOnly?: boolean;
  sort?: JobSortOrder;
  userCoords?: { lat: number; lng: number } | null;
  radiusKm?: number;
}

export interface RankedJobEntry {
  job: Job;
  match: MatchResult | null;
}

/**
 * Pure delivery job search pipeline:
 * 1) Excludes closed/paused/expired/unapproved listings
 * 2) Enforces strict city/locality/pincode/radius filtering BEFORE ranking & pagination
 * 3) Ranks matching candidates only (never leaking unrelated cities into filtered results)
 */
export function filterAndRankDeliveryJobs(
  jobs: Job[],
  criteria: JobSearchCriteria,
  authenticatedWorker?: WorkerProfile | null,
  now: Date = new Date()
): RankedJobEntry[] {
  const needle = (criteria.q ?? '').trim().toLowerCase();
  const cityFilter = (criteria.city ?? '').trim();
  const areaFilter = (criteria.area ?? '').trim();
  const cats = criteria.cats ?? [];
  const empType = criteria.empType ?? 'any';
  const deliveryMode = criteria.deliveryMode ?? 'any';
  const payMode = criteria.payMode ?? 'any';
  const validUserCoords =
    criteria.userCoords && isValidCoordinate(criteria.userCoords.lat, criteria.userCoords.lng)
      ? criteria.userCoords
      : null;
  const maxRadius = criteria.radiusKm ?? 15;

  const filtered = jobs.filter((j) => {
    if (!isLiveJob(j, now)) return false;

    if (cityFilter && cityFilter !== 'All') {
      if (!locationMatchesQuery(j.city, j.area, cityFilter, j.pincode)) return false;
    }

    if (areaFilter && areaFilter !== 'any') {
      if (!locationMatchesQuery(j.city, j.area, areaFilter, j.pincode)) return false;
    }

    if (validUserCoords && (!cityFilter || cityFilter === 'All')) {
      const center = INDIA_CENTROIDS[normalizeCityAlias(j.city)];
      if (!center) return false;
      if (haversineKm(validUserCoords, center) > maxRadius) return false;
    }

    if (cats.length > 0) {
      const jobCatV2 = j.delivery_category ?? mapLegacyCategoryToV2(j.category);
      if (!cats.includes(jobCatV2) && !cats.includes(j.category)) return false;
    }

    if (empType !== 'any' && (j.employment_type ?? 'full_time') !== empType) return false;
    if (deliveryMode !== 'any' && normalizeDeliveryMode(j.delivery_mode ?? j.vehicle) !== deliveryMode) return false;
    if (payMode !== 'any' && (j.compensation_mode ?? 'monthly') !== payMode) return false;
    if (criteria.fresherOnly && !j.fresher_friendly && !String(j.experience).toLowerCase().includes('fresher')) return false;
    if (criteria.companyVehicleOnly && !j.company_vehicle_provided) return false;
    if (criteria.fuelOnly && !j.fuel_allowance && !j.ev_charging_allowance) return false;
    if (criteria.noLicence && j.licence_required) return false;
    if (criteria.verifiedOnly && j.employer_status !== 'verified') return false;

    if (needle) {
      const hay = `${j.title} ${j.company} ${j.city} ${j.area} ${j.pincode ?? ''} ${j.reporting_hub ?? ''} ${deliveryCategoryLabel(j.delivery_category ?? j.category, 'en')}`.toLowerCase();
      const locMatch = locationMatchesQuery(j.city, j.area, needle, j.pincode);
      if (!hay.includes(needle) && !locMatch) return false;
    }

    return true;
  });

  const entries: RankedJobEntry[] = filtered.map((job) => ({
    job,
    match: authenticatedWorker ? evaluateJobMatch(authenticatedWorker, job) : null,
  }));

  const sortOrder: JobSortOrder = criteria.sort ?? (authenticatedWorker ? 'match' : 'newest');
  entries.sort((a, b) => {
    if (sortOrder === 'match' && a.match && b.match) {
      return Number(b.match.eligible) - Number(a.match.eligible) || b.match.score - a.match.score;
    }
    if (sortOrder === 'salary') {
      return comparableMonthlyEstimate(b.job).monthlyValue - comparableMonthlyEstimate(a.job).monthlyValue;
    }
    if (sortOrder === 'expiring') {
      return new Date(a.job.expires_at).getTime() - new Date(b.job.expires_at).getTime();
    }
    return new Date(b.job.created_at).getTime() - new Date(a.job.created_at).getTime();
  });

  return entries;
}
