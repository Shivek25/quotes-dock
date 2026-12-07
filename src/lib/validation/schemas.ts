import { z } from 'zod';

export const quoteSubmissionSchema = z.object({
  slug: z
    .string()
    .trim()
    .min(2)
    .max(80)
    .regex(/^[a-z0-9-]+$/, 'Invalid business page link'),
  customerName: z
    .string()
    .trim()
    .min(2, 'Please enter your name (at least 2 characters)')
    .max(80),
  customerPhone: z
    .string()
    .trim()
    .min(7, 'Please enter a valid mobile number')
    .max(30),
  customerPostal: z
    .string()
    .trim()
    .min(3, 'Please enter your Zip Code or Postcode')
    .max(16),
  vehicleSize: z.enum(['sedan', 'suv', 'truck_xl']),
  packageId: z.string().trim().min(1).max(50),
  conditionLevel: z.enum(['standard', 'pet_hair', 'heavy_soil']),
  addonsSelected: z.array(z.string().trim().max(50)).max(6).default([]),
  preferredTiming: z.enum(['this_week', 'next_week', 'flexible']),
  notes: z.string().trim().max(400).optional().default(''),
  website_url: z.string().max(0).optional().default(''),
  isFounderSelfTest: z.boolean().optional().default(false),
});

export const newProspectSchema = z.object({
  businessName: z.string().trim().min(2, 'Business name is required').max(90),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9-]+$/, 'Slug can only contain lowercase letters, numbers, and hyphens')
    .min(2)
    .max(80)
    .optional()
    .or(z.literal('')),
  city: z.string().trim().min(2, 'City is required').max(80),
  country: z.enum(['US', 'UK']).default('US'),
  serviceArea: z.string().trim().min(3, 'Service area is required').max(160),
  phoneDisplay: z.string().trim().max(30).optional().default(''),
  instagramHandle: z.string().trim().min(2, 'Instagram or Facebook handle is required').max(160),
  ratingScore: z.string().trim().min(1).max(10).default('4.9'),
  reviewCount: z.coerce.number().int().min(0).max(10000).default(0),
  personalizationNote: z
    .string()
    .trim()
    .min(5, 'Add a short 1-line personalization note so your outreach feels genuine')
    .max(280),
  baseSedanPrice: z.preprocess(
    (val) => (val === '' || val === null || val === undefined ? undefined : val),
    z.coerce.number().int().min(45).max(1000).optional()
  ),
});

export const updateOutreachDraftSchema = z.object({
  id: z.string().trim().min(2).max(80),
  prospectId: z.string().trim().min(2).max(80),
  messageBody: z
    .string()
    .trim()
    .min(10, 'Message cannot be empty')
    .max(2000)
    .optional(),
  approvalStatus: z
    .enum(['draft', 'approved', 'sent_manually', 'replied'])
    .optional(),
});

const safePhotoUrlSchema = z
  .string()
  .trim()
  .max(500)
  .refine(
    (val) =>
      val === '' ||
      val.startsWith('/') ||
      val.startsWith('https://'),
    'Photo URLs must start with https:// or /'
  );

export function isSafePublicWebhookUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return true;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return false;
    if (parsed.username || parsed.password) return false;
    const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
    if (!host || !host.includes('.')) return false;
    if (
      host === 'localhost' ||
      host === '::1' ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      host.endsWith('.localhost')
    ) {
      return false;
    }
    // Block IPv4 private / loopback / link-local ranges
    const ipv4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
    if (ipv4) {
      const a = Number(ipv4[1]);
      const b = Number(ipv4[2]);
      if (
        a === 0 ||
        a === 10 ||
        a === 127 ||
        (a === 169 && b === 254) ||
        (a === 172 && b >= 16 && b <= 31) ||
        (a === 192 && b === 168)
      ) {
        return false;
      }
    }
    return true;
  } catch {
    return false;
  }
}

const safeWebhookUrlSchema = z
  .string()
  .trim()
  .max(500)
  .refine(
    isSafePublicWebhookUrl,
    'Webhook URL must be a valid public https:// URL (localhost and private IPs are blocked)'
  );

export const galleryItemEditSchema = z.object({
  id: z.string().trim().min(1).max(40).optional(),
  title: z.string().trim().min(2, 'Job title is too short').max(100),
  vehicleLabel: z.string().trim().min(2, 'Vehicle label is too short').max(80),
  servicePerformed: z.string().trim().min(2, 'Service performed is too short').max(100),
  resultSummary: z.string().trim().max(260).optional().default(''),
  beforeNote: z.string().trim().max(160).optional().default(''),
  afterNote: z.string().trim().max(160).optional().default(''),
  imageUrl: safePhotoUrlSchema.optional().default(''),
  beforeImageUrl: safePhotoUrlSchema.optional().default(''),
});

export const updateProspectModeSchema = z.object({
  prospectId: z.string().trim().min(2).max(80),
  mode: z.enum(['preview', 'live']).optional(),
  ownerEmail: z
    .string()
    .trim()
    .email('Please enter a valid owner email address')
    .optional()
    .or(z.literal('')),
  webhookUrl: safeWebhookUrlSchema.optional(),
  availabilityStatus: z.enum(['open', 'limited', 'booked_out']).optional(),
  rotatePortalToken: z.boolean().optional(),
  phoneDisplay: z.string().trim().max(30).optional(),
  serviceArea: z.string().trim().min(3, 'Service area is too short').max(160).optional(),
  ratingScore: z.string().trim().min(1).max(10).optional(),
  reviewCount: z.coerce.number().int().min(0).max(10000).optional(),
  baseSedanPrice: z.preprocess(
    (val) => (val === '' || val === null || val === undefined ? undefined : val),
    z.coerce.number().int().min(45).max(1000).optional()
  ),
  photoUrls: z.array(safePhotoUrlSchema).max(6).optional(),
  galleryItems: z.array(galleryItemEditSchema).max(6).optional(),
  trustPoints: z
    .array(z.string().trim().min(2).max(90))
    .min(1)
    .max(6)
    .optional(),
});

export const deleteProspectSchema = z.object({
  prospectId: z.string().trim().min(2).max(80),
});

export const candidateItemSchema = z.object({
  businessName: z.string().trim().min(2).max(120),
  city: z.string().trim().min(2).max(80),
  country: z.enum(['US', 'UK']).default('US'),
  serviceArea: z.string().trim().min(2).max(180),
  phoneDisplay: z.string().trim().max(40).optional().default(''),
  instagramHandle: z.string().trim().max(160).optional().default(''),
  websiteUrl: z.string().trim().max(400).optional().default(''),
  ratingScore: z.string().trim().min(1).max(10).default('4.9'),
  reviewCount: z.coerce.number().int().min(0).max(50000).default(35),
  fitScore: z.coerce.number().int().min(1).max(100).default(75),
  fitSignals: z.array(z.string().trim().max(80)).max(8).default([]),
  hasInstantQuote: z.boolean().optional().default(false),
  personalizationNote: z.string().trim().min(5).max(280),
});

export const upsertCandidatesBatchSchema = z.object({
  candidates: z.array(candidateItemSchema).min(1).max(10),
  replaceCity: z.boolean().optional().default(false),
});

export const updateCandidateStatusSchema = z.object({
  id: z.string().trim().min(2).max(80),
  status: z.enum(['new', 'promoted', 'dismissed']),
});

export const ownerLeadUpdateSchema = z.object({
  ownerToken: z
    .string()
    .trim()
    .regex(/^[a-f0-9]{32,128}$/, 'Invalid owner portal token'),
  quoteId: z.string().trim().min(2).max(80),
  leadStatus: z.enum(['new', 'contacted', 'booked', 'archived']),
});

export const ownerSettingsUpdateSchema = z.object({
  ownerToken: z
    .string()
    .trim()
    .regex(/^[a-f0-9]{32,128}$/, 'Invalid owner portal token'),
  availabilityStatus: z.enum(['open', 'limited', 'booked_out']),
  baseSedanPrice: z.preprocess(
    (val) => (val === '' || val === null || val === undefined ? undefined : val),
    z.coerce.number().int().min(45).max(1000).optional()
  ),
  phoneDisplay: z.string().trim().max(30).optional(),
});

export const newInquirySchema = z.object({
  inquiryType: z
    .enum(['free_preview_request', 'claim_page', 'removal_request'])
    .default('free_preview_request'),
  prospectId: z.string().trim().max(80).optional().default(''),
  slug: z
    .string()
    .trim()
    .max(80)
    .regex(/^[a-z0-9-]*$/, 'Invalid page slug')
    .optional()
    .default(''),
  businessName: z
    .string()
    .trim()
    .min(2, 'Please enter your detailing business name')
    .max(120),
  ownerName: z
    .string()
    .trim()
    .min(2, 'Please enter your name')
    .max(80),
  contactInfo: z
    .string()
    .trim()
    .min(4, 'Please enter an email, mobile number, or Instagram handle')
    .max(160),
  city: z.string().trim().max(80).optional().default(''),
  country: z.enum(['US', 'UK']).default('US'),
  planTier: z.enum(['founding', 'standard']).default('founding'),
  notes: z.string().trim().max(500).optional().default(''),
  website_url: z.string().max(0).optional().default(''),
});

export const updateInquiryStatusSchema = z.object({
  id: z.string().trim().min(2).max(80),
  status: z.enum(['new', 'contacted', 'paid', 'archived']),
});
