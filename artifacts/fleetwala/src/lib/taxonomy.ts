/**
 * FleetWala 2.0 Controlled Delivery-Only Job Taxonomy & Validation
 * Rejects non-delivery roles while safely preserving historical V1 category names.
 */

export const DELIVERY_CATEGORIES = [
  { code: 'food_delivery', label: 'Food Delivery Executive', labelHi: 'फूड डिलीवरी एग्जीक्यूटिव', legacy: 'Delivery' },
  { code: 'grocery_delivery', label: 'Grocery Delivery Executive', labelHi: 'ग्रॉसरी डिलीवरी एग्जीक्यूटिव', legacy: 'Delivery' },
  { code: 'quick_commerce', label: 'Quick Commerce Delivery Partner', labelHi: 'क्विक कॉमर्स डिलीवरी पार्टनर', legacy: 'Delivery' },
  { code: 'ecommerce_delivery', label: 'E-commerce Delivery Executive', labelHi: 'ई-कॉमर्स डिलीवरी एग्जीक्यूटिव', legacy: 'Delivery' },
  { code: 'courier_delivery', label: 'Courier Delivery Executive', labelHi: 'कूरियर डिलीवरी एग्जीक्यूटिव', legacy: 'Delivery' },
  { code: 'parcel_delivery', label: 'Parcel Delivery Executive', labelHi: 'पार्सल डिलीवरी एग्जीक्यूटिव', legacy: 'Delivery' },
  { code: 'medicine_delivery', label: 'Medicine Delivery Executive', labelHi: 'मेडिसिन डिलीवरी एग्जीक्यूटिव', legacy: 'Delivery' },
  { code: 'document_delivery', label: 'Document Delivery Executive', labelHi: 'डॉक्यूमेंट डिलीवरी एग्जीक्यूटिव', legacy: 'Pickup-Drop' },
  { code: 'b2b_delivery', label: 'B2B Delivery Driver', labelHi: 'B2B डिलीवरी ड्राइवर', legacy: 'Delivery' },
  { code: 'pickup_and_delivery', label: 'Pickup and Delivery Executive', labelHi: 'पिकअप और डिलीवरी एग्जीक्यूटिव', legacy: 'Pickup-Drop' },
  { code: 'bicycle_delivery', label: 'Bicycle Delivery Partner', labelHi: 'साइकिल डिलीवरी पार्टनर', legacy: 'Delivery' },
  { code: 'ev_delivery', label: 'EV Delivery Partner', labelHi: 'EV डिलीवरी पार्टनर', legacy: 'Delivery' },
  { code: 'lcv_driver', label: 'Light Commercial Vehicle Delivery Driver', labelHi: 'लाइट कमर्शियल वाहन ड्राइवर', legacy: 'Delivery' },
  { code: 'last_mile_associate', label: 'Last-Mile Delivery Partner', labelHi: 'लास्ट-माइल डिलीवरी पार्टनर', legacy: 'Delivery' },
] as const;

export type DeliveryCategoryCode = (typeof DELIVERY_CATEGORIES)[number]['code'];

export const EMPLOYMENT_TYPES = [
  { code: 'full_time', label: 'Full-time', labelHi: 'फुल-टाइम' },
  { code: 'part_time', label: 'Part-time', labelHi: 'पार्ट-टाइम' },
  { code: 'gig_per_order', label: 'Gig / Per Order', labelHi: 'गिग / प्रति ऑर्डर' },
  { code: 'contract', label: 'Contract', labelHi: 'कॉन्ट्रैक्ट' },
  { code: 'temporary', label: 'Temporary', labelHi: 'अस्थायी' },
  { code: 'weekend', label: 'Weekend', labelHi: 'वीकेंड' },
  { code: 'flexible_shift', label: 'Flexible Shift', labelHi: 'फ्लेक्सिबल शिफ्ट' },
] as const;

export type EmploymentTypeCode = (typeof EMPLOYMENT_TYPES)[number]['code'];

export const DELIVERY_MODES = [
  { code: 'walking', label: 'Walking (hyperlocal)', labelHi: 'पैदल (हाइपरलोकल)', requiresLicenceDefault: false },
  { code: 'bicycle', label: 'Bicycle', labelHi: 'साइकिल', requiresLicenceDefault: false },
  { code: 'motorcycle', label: 'Motorcycle', labelHi: 'मोटरसाइकिल (बाइक)', requiresLicenceDefault: true },
  { code: 'scooter', label: 'Scooter', labelHi: 'स्कूटर / स्कूटी', requiresLicenceDefault: true },
  { code: 'ev_two_wheeler', label: 'Electric Two-Wheeler', labelHi: 'इलेक्ट्रिक टू-व्हीलर (EV)', requiresLicenceDefault: false },
  { code: 'three_wheeler_goods', label: 'Three-Wheeler Goods Vehicle', labelHi: 'तीन-पहिया माल वाहन', requiresLicenceDefault: true },
  { code: 'lcv', label: 'Light Commercial Vehicle (LCV)', labelHi: 'लाइट कमर्शियल वाहन (LCV)', requiresLicenceDefault: true },
] as const;

export type DeliveryModeCode = (typeof DELIVERY_MODES)[number]['code'];

export const EMPLOYER_BUSINESS_KINDS = [
  { code: 'delivery_company', label: 'Delivery company' },
  { code: 'logistics_company', label: 'Logistics company' },
  { code: 'ecommerce_business', label: 'E-commerce business' },
  { code: 'restaurant', label: 'Restaurant / Cloud kitchen' },
  { code: 'grocery_business', label: 'Grocery / Dark store' },
  { code: 'courier_company', label: 'Courier company' },
  { code: 'pharmacy', label: 'Pharmacy / Healthcare delivery' },
  { code: 'retail_delivery', label: 'Retail business with delivery' },
  { code: 'staffing_agency', label: 'Authorized staffing agency (DSP)' },
  { code: 'local_delivery', label: 'Local delivery business' },
] as const;

export type EmployerBusinessKindCode = (typeof EMPLOYER_BUSINESS_KINDS)[number]['code'];

export const V2_APP_STAGES = [
  'applied',
  'reviewing',
  'shortlisted',
  'interview_scheduled',
  'selected',
  'hired',
  'joined',
] as const;

const DELIVERY_CODE_SET = new Set<string>(DELIVERY_CATEGORIES.map((c) => c.code));
const EMPLOYMENT_CODE_SET = new Set<string>(EMPLOYMENT_TYPES.map((t) => t.code));
const MODE_CODE_SET = new Set<string>(DELIVERY_MODES.map((m) => m.code));

const NON_DELIVERY_PATTERNS = [
  /\btelecaller\b/i,
  /\bbpo\b/i,
  /\bcustomer support executive\b/i,
  /\baccountant\b/i,
  /\bsoftware engineer\b/i,
  /\bbeautician\b/i,
  /\bfield sales\b/i,
  /\bsales executive\b/i,
  /\binsurance agent\b/i,
  /\breceptionist\b/i,
  /\bdata entry\b/i,
  /\bmarketing manager\b/i,
  /\bschool teacher\b/i,
  /\boffice\s+(staff|assistant|boy|helper|admin)\b/i,
  /\binventory\s+(staff|clerk|helper|associate|executive|manager)\b/i,
  /\bwarehouse\s+(packer|sorter|loader|helper|staff|worker|associate|picker)\b/i,
  /\b(hub|dark[- ]?store)\s+(sorter|packer|loader|picker)\b/i,
  /\b(cold[- ]?room|order)\s+picker\b/i,
  /\bforklift\b/i,
  /\bpallet\s+stacker\b/i,
  /\btally\s+clerk\b/i,
  /\b(crate|vegetable|truck)\s+loader\b/i,
  /\b(packer|sorter|loader)s?\b/i,
];

export function isValidDeliveryCategory(code?: string | null): code is DeliveryCategoryCode {
  return Boolean(code && DELIVERY_CODE_SET.has(code));
}

export function isValidEmploymentType(code?: string | null): code is EmploymentTypeCode {
  return Boolean(code && EMPLOYMENT_CODE_SET.has(code));
}

export function isValidDeliveryMode(code?: string | null): code is DeliveryModeCode {
  return Boolean(code && MODE_CODE_SET.has(code));
}

/** Reject standalone non-delivery roles (warehouse packers/sorters/loaders, inventory, office, sales, telecalling). */
export function isDeliveryJobAllowed(categoryCode: string, title = '', description = ''): boolean {
  if ((categoryCode ?? '').trim().toLowerCase() === 'warehouse') return false;
  if (!isValidDeliveryCategory(categoryCode)) return false;
  const combined = `${title} ${description}`.trim();
  return !NON_DELIVERY_PATTERNS.some((rx) => rx.test(combined));
}

/** Safely maps legacy V1 categories ('Delivery', 'Pickup-Drop', 'Warehouse', 'Hub') without deleting old records. */
export function mapLegacyCategoryToV2(legacyCategory?: string | null): DeliveryCategoryCode {
  const c = (legacyCategory ?? '').trim();
  if (isValidDeliveryCategory(c)) return c;
  const lower = c.toLowerCase();
  if (lower.includes('pickup')) return 'pickup_and_delivery';
  if (lower.includes('bicycle')) return 'bicycle_delivery';
  if (lower.includes('ev')) return 'ev_delivery';
  if (lower.includes('food')) return 'food_delivery';
  if (lower.includes('grocery')) return 'grocery_delivery';
  if (lower.includes('quick')) return 'quick_commerce';
  if (lower.includes('medicine') || lower.includes('pharma')) return 'medicine_delivery';
  if (lower.includes('courier')) return 'courier_delivery';
  if (lower.includes('document')) return 'document_delivery';
  if (lower.includes('lcv') || lower.includes('commercial')) return 'lcv_driver';
  if (lower.includes('b2b')) return 'b2b_delivery';
  if (lower.includes('warehouse') || lower.includes('hub')) return 'last_mile_associate';
  return 'parcel_delivery';
}

export function mapDeliveryCodeToLegacy(code: DeliveryCategoryCode): 'Delivery' | 'Pickup-Drop' | 'Warehouse' | 'Hub' {
  const found = DELIVERY_CATEGORIES.find((c) => c.code === code);
  return (found?.legacy as 'Delivery' | 'Pickup-Drop' | 'Warehouse' | 'Hub') ?? 'Delivery';
}

export function deliveryCategoryLabel(code?: string | null, lang: 'en' | 'hi' = 'en'): string {
  const resolved = mapLegacyCategoryToV2(code);
  const entry = DELIVERY_CATEGORIES.find((c) => c.code === resolved) as { label: string; labelHi: string } | undefined;
  return lang === 'hi' ? entry?.labelHi ?? entry?.label ?? 'Delivery' : entry?.label ?? 'Delivery';
}

export function employmentTypeLabel(code?: string | null, lang: 'en' | 'hi' = 'en'): string {
  const entry = EMPLOYMENT_TYPES.find((t) => t.code === code);
  if (!entry) return lang === 'hi' ? 'फुल-टाइम' : 'Full-time';
  return lang === 'hi' ? entry.labelHi : entry.label;
}

export function deliveryModeLabel(code?: string | null, lang: 'en' | 'hi' = 'en'): string {
  const normalized = normalizeDeliveryMode(code);
  const entry = DELIVERY_MODES.find((m) => m.code === normalized);
  if (!entry) return lang === 'hi' ? 'मोटरसाइकिल' : 'Motorcycle';
  return lang === 'hi' ? entry.labelHi : entry.label;
}

export function normalizeDeliveryMode(raw?: string | null): DeliveryModeCode {
  const v = (raw ?? '').trim().toLowerCase();
  if (isValidDeliveryMode(v)) return v;
  if (v === 'ev' || v.includes('e-bike') || v.includes('electric')) return 'ev_two_wheeler';
  if (v.includes('bicycle') || v === 'cycle') return 'bicycle';
  if (v.includes('walk')) return 'walking';
  if (v.includes('scooter') || v.includes('scooty')) return 'scooter';
  if (v.includes('three') || v.includes('3w') || v.includes('auto')) return 'three_wheeler_goods';
  if (v.includes('lcv') || v.includes('van') || v.includes('tempo')) return 'lcv';
  return 'motorcycle';
}

/**
 * Comparable monthly-equivalent INR figure ONLY for transparent UI sorting (`highest comparable earnings`),
 * clearly distinguishing guaranteed monthly salary from estimated daily/per-order extrapolations.
 */
export function comparableMonthlyEstimate(job: {
  compensation_mode?: 'monthly' | 'daily' | 'per_order';
  min_salary: number;
  max_salary: number;
  daily_pay_inr?: number | null;
  per_order_pay_inr?: number | null;
}): { monthlyValue: number; isEstimated: boolean; basisNote: string } {
  const mode = job.compensation_mode ?? 'monthly';
  if (mode === 'daily' && job.daily_pay_inr && job.daily_pay_inr > 0) {
    return {
      monthlyValue: job.daily_pay_inr * 26,
      isEstimated: true,
      basisNote: `Estimated (~26 working days × ₹${job.daily_pay_inr}/day); actual pay depends on attendance.`,
    };
  }
  if (mode === 'per_order' && job.per_order_pay_inr && job.per_order_pay_inr > 0) {
    // Conservative comparison benchmark (15 orders/day * 26 days) explicitly marked variable
    return {
      monthlyValue: Math.max(job.max_salary || 0, job.per_order_pay_inr * 15 * 26),
      isEstimated: true,
      basisNote: `Variable per-order pay (₹${job.per_order_pay_inr}/order); total earnings depend on order volume.`,
    };
  }
  return {
    monthlyValue: job.max_salary || job.min_salary || 0,
    isEstimated: false,
    basisNote: 'Fixed / stated monthly pay range',
  };
}

/** Trust & scam detector flagging suspicious fee claims, unreal promises, or OTP requests. */
export function detectSuspiciousListingClaims(text: string): string[] {
  const warnings: string[] = [];
  if (/(deposit|registration fee|pay to join|security amount|joining fee|uniform fee upfront)/i.test(text)) {
    warnings.push('Mentions upfront registration/security fee or deposit.');
  }
  if (/(send otp|share otp|upi pin|bank password|atm pin|cvv)/i.test(text)) {
    warnings.push('Requests OTP, UPI PIN, or banking credentials.');
  }
  if (/(earn 1,?00,?000|1 lakh weekly|guaranteed 90,?000)/i.test(text)) {
    warnings.push('Contains unusually high or potentially misleading earnings claims.');
  }
  return warnings;
}
