import { z } from 'zod';
import { isValidLocalDate, isValidTimezone } from '../dates/localDate.js';
import { ISO_4217_CURRENCIES } from '../money/minorUnits.js';

export const CURRENT_SCHEMA_VERSION = 1;

export const LocalDateSchema = z.string().refine((v) => isValidLocalDate(v), {
  message: 'Must be a valid YYYY-MM-DD local calendar date',
});

export const TimezoneSchema = z
  .string()
  .refine((v) => isValidTimezone(v), { message: 'Must be a valid IANA timezone' });

export const CurrencyCodeSchema = z
  .string()
  .transform((v) => v.trim().toUpperCase())
  .refine((v) => v in ISO_4217_CURRENCIES, { message: 'Unsupported ISO-4217 currency code' });

export const ThemeModeSchema = z.enum(['light', 'dark', 'system']);
export const AccentTokenSchema = z.enum(['sage', 'clay', 'slate', 'plum']);
export const WeekStartSchema = z.enum(['monday', 'sunday']);
export const WidgetSizeSchema = z.enum(['1x1', '2x1', '2x2', '4x1', '4x2']);
export type WidgetSize = z.infer<typeof WidgetSizeSchema>;

/** Universal persisted document metadata (AGENTS.md §2.4). */
export const BaseDocumentSchema = z.object({
  id: z.string().min(1),
  schemaVersion: z.number().int().min(1),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
  revision: z.number().int().min(1),
  deletedAt: z.string().datetime().nullable().default(null),
  deletedBy: z.string().nullable().default(null),
  purgeAfter: z.string().datetime().nullable().default(null),
});

export type BaseDocument = z.infer<typeof BaseDocumentSchema>;

export const BentoWidgetPlacementSchema = z.object({
  instanceId: z.string().min(1),
  pluginId: z.string().min(1),
  widgetId: z.string().min(1),
  size: WidgetSizeSchema,
  order: z.number().int().min(0),
});

export type BentoWidgetPlacement = z.infer<typeof BentoWidgetPlacementSchema>;

export const ViewportLayoutsSchema = z.object({
  desktop: z.array(BentoWidgetPlacementSchema),
  tablet: z.array(BentoWidgetPlacementSchema),
  mobile: z.array(BentoWidgetPlacementSchema),
});

export type ViewportLayouts = z.infer<typeof ViewportLayoutsSchema>;

export const UserProfileSchema = BaseDocumentSchema.extend({
  uid: z.string().min(1),
  displayName: z.string().min(1).max(80),
  email: z.string().email().nullable().default(null),
  photoUrl: z.string().url().nullable().default(null),
  timezone: TimezoneSchema,
  displayCurrency: CurrencyCodeSchema,
  onboardingCompleted: z.boolean().default(false),
  onboardingChecklistDismissed: z.boolean().default(false),
  starterPresetId: z.string().nullable().default(null),
});

export type UserProfile = z.infer<typeof UserProfileSchema>;

export const UserPreferencesSchema = BaseDocumentSchema.extend({
  uid: z.string().min(1),
  themeMode: ThemeModeSchema.default('system'),
  accent: AccentTokenSchema.default('sage'),
  weekStart: WeekStartSchema.default('monday'),
  backupReminderDays: z.number().int().min(0).max(365).default(30),
  lastBackupExportedAt: z.string().datetime().nullable().default(null),
  mobilePinnedTabs: z.array(z.string()).max(4).default(['dashboard']),
  bentoLayouts: ViewportLayoutsSchema.default({ desktop: [], tablet: [], mobile: [] }),
});

export type UserPreferences = z.infer<typeof UserPreferencesSchema>;

export const ModuleConfigSchema = BaseDocumentSchema.extend({
  pluginId: z.string().min(1),
  enabled: z.boolean(),
  navOrder: z.number().int().min(0),
  settings: z.record(z.unknown()).default({}),
});

export type ModuleConfig = z.infer<typeof ModuleConfigSchema>;

export const PluginRecordSchema = BaseDocumentSchema.extend({
  pluginId: z.string().min(1),
  entityType: z.string().min(1),
  localDate: LocalDateSchema.optional(),
  timezone: TimezoneSchema.optional(),
  payload: z.record(z.unknown()),
});

export type PluginRecord = z.infer<typeof PluginRecordSchema>;

export const BackupPluginPayloadSchema = z.object({
  pluginId: z.string().min(1),
  schemaVersion: z.number().int().min(1),
  exportedAt: z.string().datetime(),
  records: z.record(z.array(PluginRecordSchema)),
});

export type BackupPluginPayload = z.infer<typeof BackupPluginPayloadSchema>;

/** Plain JSON portable backup archive (Phase 1 Zero-Data-Loss format). */
export const BackupArchiveV1Schema = z.object({
  format: z.literal('trifena-backup-v1'),
  appVersion: z.string().min(1),
  schemaVersion: z.number().int().min(1),
  exportedAt: z.string().datetime(),
  scope: z.object({
    spaceType: z.enum(['personal', 'circle']),
    spaceId: z.string().min(1),
  }),
  sha256Checksum: z.string().regex(/^[a-f0-9]{64}$/),
  data: z.object({
    profile: UserProfileSchema,
    preferences: UserPreferencesSchema,
    moduleConfigs: z.array(ModuleConfigSchema),
    plugins: z.record(BackupPluginPayloadSchema),
  }),
});

export type BackupArchiveV1 = z.infer<typeof BackupArchiveV1Schema>;

export const BackupArchiveV2Schema = BackupArchiveV1Schema.extend({
  format: z.literal('trifena-backup-v2'),
  schemaVersion: z.literal(2),
  data: BackupArchiveV1Schema.shape.data.extend({
    legacy: z.record(BackupPluginPayloadSchema),
    history: z.array(
      BaseDocumentSchema.extend({ source: z.string(), document: z.record(z.unknown()) }),
    ),
  }),
});
export type BackupArchiveV2 = z.infer<typeof BackupArchiveV2Schema>;

/** Adds the remaining modules. The layout is unchanged, so older archives upgrade without loss. */
export const BackupArchiveV3Schema = BackupArchiveV2Schema.extend({
  format: z.literal('trifena-backup-v3'),
  schemaVersion: z.literal(3),
});
export type BackupArchiveV3 = z.infer<typeof BackupArchiveV3Schema>;
