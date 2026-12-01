import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  DELIVERY_CATEGORIES,
  DELIVERY_MODES,
  EMPLOYMENT_TYPES,
  comparableMonthlyEstimate,
  detectSuspiciousListingClaims,
  isDeliveryJobAllowed,
  mapLegacyCategoryToV2,
} from './taxonomy';
import { locationMatchesQuery, normalizeCityAlias, normalizeLocalityName } from './locations';
import { evaluateJobMatch } from './matching';
import { isValidAppStatusTransition } from './rules';
import type { Job, WorkerProfile } from './types';

describe('FleetWala 2.0 Delivery Domain, Matching & Lifecycle Rules', () => {
  it('enforces exact 14 delivery categories, 7 employment types, and 7 delivery modes', () => {
    assert.equal(DELIVERY_CATEGORIES.length, 14);
    assert.equal(EMPLOYMENT_TYPES.length, 7);
    assert.equal(DELIVERY_MODES.length, 7);
    assert.equal(isDeliveryJobAllowed('quick_commerce', 'Quick Commerce Rider'), true);
    assert.equal(isDeliveryJobAllowed('parcel_delivery', 'Telecaller Executive'), false);
    assert.equal(isDeliveryJobAllowed('sales_exec' as string, 'Field Sales'), false);
    assert.equal(mapLegacyCategoryToV2('Delivery'), 'parcel_delivery');
    assert.equal(mapLegacyCategoryToV2('Pickup-Drop'), 'pickup_and_delivery');
    assert.equal(mapLegacyCategoryToV2('Hub'), 'last_mile_associate');
  });

  it('normalizes India-wide city aliases and locality names accurately', () => {
    assert.equal(normalizeCityAlias('New Delhi'), 'Delhi NCR');
    assert.equal(normalizeCityAlias('Gurgaon'), 'Delhi NCR');
    assert.equal(normalizeCityAlias('Bangalore'), 'Bengaluru');
    assert.equal(normalizeLocalityName('Gurgaon Sec 18'), 'Gurugram Sec 18');
    assert.equal(locationMatchesQuery('Delhi NCR', 'Dwarka', 'delhi'), true);
    assert.equal(locationMatchesQuery('Bengaluru', 'Koramangala', 'bangalore'), true);
  });

  it('detects prohibited joining fees and OTP/credential scams', () => {
    assert.ok(detectSuspiciousListingClaims('Rider must pay registration fee 1500').length >= 1);
    assert.ok(detectSuspiciousListingClaims('Send OTP to confirm hub joining').length >= 1);
    assert.equal(detectSuspiciousListingClaims('Weekly payout with free helmet and fuel card').length, 0);
  });

  it('distinguishes guaranteed monthly salary from variable per-order/daily estimates', () => {
    const fixed = comparableMonthlyEstimate({ compensation_mode: 'monthly', min_salary: 18000, max_salary: 24000 });
    assert.equal(fixed.isEstimated, false);
    assert.equal(fixed.monthlyValue, 24000);

    const perOrder = comparableMonthlyEstimate({ compensation_mode: 'per_order', min_salary: 0, max_salary: 15000, per_order_pay_inr: 45 });
    assert.equal(perOrder.isEstimated, true);
    assert.ok(perOrder.basisNote.includes('Variable per-order'));
  });

  it('enforces mandatory driving licence gate & deterministic 100-pt ranking without AI claims', () => {
    const workerNoLicence: WorkerProfile = {
      first_name: 'Ankul',
      city: 'Delhi NCR',
      area: 'Dwarka',
      experience: 'Fresher',
      vehicle: 'Two-wheeler',
      own_vehicle: true,
      has_driving_licence: false,
      available: true,
      discoverable: false,
      preferred_categories: ['quick_commerce'],
      shift_preference: 'Day',
      joining_availability: 'immediate',
    };
    const licenceJob: Job = {
      id: 'j-1',
      employer_id: 'e-1',
      title: 'Quick Commerce Rider',
      company: 'Hub Partner',
      city: 'Delhi NCR',
      area: 'Dwarka',
      category: 'quick_commerce',
      delivery_category: 'quick_commerce',
      delivery_mode: 'motorcycle',
      min_salary: 18000,
      max_salary: 24000,
      shift: 'Day 9–6',
      vehicle: 'Two-wheeler',
      fuel_allowance: true,
      licence_required: true,
      fresher_friendly: true,
      immediate_joining: true,
      experience: 'Fresher',
      description: 'Parcel route',
      openings: 5,
      status: 'approved',
      expires_at: new Date(Date.now() + 86400_000).toISOString(),
      created_at: new Date().toISOString(),
    };
    const deniedMatch = evaluateJobMatch(workerNoLicence, licenceJob);
    assert.equal(deniedMatch.eligible, false);
    assert.ok(deniedMatch.ineligibilityReasons.includes('Requires valid driving licence'));
    assert.ok(deniedMatch.score <= 45);

    const eligibleMatch = evaluateJobMatch({ ...workerNoLicence, has_driving_licence: true }, licenceJob);
    assert.equal(eligibleMatch.eligible, true);
    assert.equal(eligibleMatch.score, 100);
    assert.ok(eligibleMatch.reasons.includes('Within preferred area'));
  });

  it('enforces 7-stage V2 hiring transitions and prevents downgrading hired/joined', () => {
    assert.equal(isValidAppStatusTransition('applied', 'interview_scheduled'), true);
    assert.equal(isValidAppStatusTransition('interview_scheduled', 'selected'), true);
    assert.equal(isValidAppStatusTransition('selected', 'hired'), true);
    assert.equal(isValidAppStatusTransition('hired', 'joined'), true);
    assert.equal(isValidAppStatusTransition('hired', 'shortlisted'), false);
    assert.equal(isValidAppStatusTransition('joined', 'applied'), false);
    assert.equal(isValidAppStatusTransition('rejected', 'shortlisted'), false);
  });
});
