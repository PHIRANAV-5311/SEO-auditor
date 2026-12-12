import { z } from 'zod';

export const auditConfigSchema = z.object({
  maxPages: z.union([z.literal(100), z.literal(500), z.literal(2000), z.literal(10000)]).default(100),
  maxDepth: z.number().int().min(1).max(20).default(5),
  requestTimeoutMs: z.number().int().min(2000).max(60000).default(15000),
  renderTimeoutMs: z.number().int().min(5000).max(60000).default(25000),
  concurrency: z.number().int().min(1).max(25).default(4),
  scopePolicy: z.enum(['same_origin', 'same_registrable_domain', 'approved_subdomains']).default('same_origin'),
  approvedSubdomains: z.array(z.string().min(1).max(253)).max(20).default([]),
  includePatterns: z.array(z.string().min(1).max(256)).max(30).default([]),
  excludePatterns: z.array(z.string().min(1).max(256)).max(30).default([]),
  deviceProfile: z.enum(['desktop', 'mobile']).default('mobile'),
  enableRendering: z.boolean().default(true),
  maxRenderPages: z.number().int().min(0).max(10000).optional(),
  enablePageSpeed: z.boolean().default(true),
  pageSpeedSampleSize: z.number().int().min(1).max(20).default(5),
  competitorUrls: z.array(z.string().url()).max(3).default([]),
});

export const createAuditRequestSchema = z.object({
  url: z.string().trim().min(1, 'Website URL is required').max(2048),
  projectId: z.string().uuid().optional(),
  config: auditConfigSchema.partial().optional(),
});

export const registerRequestSchema = z.object({
  email: z.string().trim().email().max(255),
  password: z.string().min(8).max(128),
  name: z.string().trim().min(1).max(120),
  organizationName: z.string().trim().min(1).max(120).optional(),
});

export const loginRequestSchema = z.object({
  email: z.string().trim().email().max(255),
  password: z.string().min(1).max(128),
});

export const forgotPasswordRequestSchema = z.object({
  email: z.string().trim().email().max(255),
});

export const resetPasswordRequestSchema = z.object({
  token: z.string().min(16).max(256),
  newPassword: z.string().min(8).max(128),
});

export const updateFixStatusSchema = z.object({
  issueFamily: z.string().min(1).max(128),
  status: z.enum(['open', 'marked_completed_unverified']),
  notes: z.string().max(1000).optional(),
});

export const simulateProjectionSchema = z.object({
  resolvedIssueFamilies: z.array(z.string().min(1).max(128)).max(50),
});

export const upsertIntegrationSchema = z.object({
  provider: z.enum(['moz', 'ahrefs', 'semrush', 'ai_visibility', 'pagespeed']),
  apiKey: z.string().trim().min(4).max(512),
  label: z.string().trim().max(100).optional(),
  metadata: z.record(z.string(), z.string()).optional(),
});
