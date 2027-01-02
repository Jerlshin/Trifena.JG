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

export const ThemeModeSchema = z.enum(['light', 'dark', 'system', 'golden', 'evening', 'auto']);
export const AccentTokenSchema = z.enum(['sage', 'clay', 'slate', 'plum', 'ochre', 'pine']);
export const SurfaceStyleSchema = z.enum(['linen', 'studio']);
export const DensityModeSchema = z.enum(['spacious', 'balanced', 'compact']);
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

export type BaseDocument = z.infer<typeof BaseDocumentSchema> & {
  /** When the server took the last change, in milliseconds. Set by the store and never by the app. */
  syncedAt?: number;
};

export const BentoWidgetPlacementSchema = z.object({
  instanceId: z.string().min(1),
  pluginId: z.string().min(1),
  widgetId: z.string().min(1),
  size: WidgetSizeSchema,
  order: z.number().int().min(0),
  config: z.record(z.unknown()).optional(),
});

export type BentoWidgetPlacement = z.infer<typeof BentoWidgetPlacementSchema>;

export const ViewportLayoutsSchema = z.object({
  desktop: z.array(BentoWidgetPlacementSchema),
  tablet: z.array(BentoWidgetPlacementSchema),
  mobile: z.array(BentoWidgetPlacementSchema),
});

export type ViewportLayouts = z.infer<typeof ViewportLayoutsSchema>;

export const LifeAreaSchema = z.object({
  id: z.string().min(1).max(32),
  label: z.string().min(1).max(40),
  tone: z.enum(['accent', 'positive', 'warning', 'shared', 'neutral']).default('accent'),
});
export type LifeArea = z.infer<typeof LifeAreaSchema>;

export const SceneDefinitionSchema = z.object({
  id: z.string().min(1).max(40),
  name: z.string().min(1).max(48),
  description: z.string().max(140).default(''),
  density: DensityModeSchema.optional(),
  accent: AccentTokenSchema.optional(),
  quickCaptureDefault: z.string().max(40).optional(),
  lowBattery: z.boolean().optional(),
  layouts: ViewportLayoutsSchema,
});
export type SceneDefinition = z.infer<typeof SceneDefinitionSchema>;

export const AutomationRuleSchema = z.object({
  id: z.string().min(1).max(64),
  name: z.string().min(1).max(100),
  enabled: z.boolean().default(true),
  trigger: z.object({
    event: z.enum([
      'record.created',
      'record.completed',
      'habit.routine_finished',
      'goal.reached',
      'journal.checkin_saved',
      'trip.phase_changed',
      'capsule.unlocked',
      'scene.changed',
      'session.first_open_today',
    ]),
    pluginId: z.string().max(40).optional(),
    /** A finer event, such as `book.finished`. New names go here: an unknown `event` is refused. */
    on: z.string().max(40).optional(),
  }),
  conditions: z
    .array(
      z.object({
        field: z.string().max(60),
        op: z.enum(['eq', 'lte', 'gte', 'contains']),
        value: z.union([z.string(), z.number(), z.boolean()]),
      }),
    )
    .default([]),
  action: z.discriminatedUnion('type', [
    z.object({
      type: z.literal('prompt_capture'),
      targetPlugin: z.string().max(40),
      message: z.string().max(180),
      /** What the capture line starts with. `{field}` takes a text from the record it is about. */
      words: z.string().max(80).optional(),
    }),
    z.object({
      type: z.literal('suggest_scene'),
      sceneId: z.string().max(40),
      message: z.string().max(180),
    }),
    z.object({
      type: z.literal('suggest_low_battery'),
      message: z.string().max(180),
    }),
    z.object({
      type: z.literal('show_calm_card'),
      title: z.string().max(80),
      body: z.string().max(220),
      ctaRoute: z.string().max(120).optional(),
    }),
  ]),
  cooldown: z.enum(['once_per_day', 'once_per_item', 'always']).default('once_per_day'),
});
export type AutomationRule = z.infer<typeof AutomationRuleSchema>;

export const CustomFieldSchema = z.object({
  key: z.string().regex(/^[a-z][a-z0-9_]{0,23}$/),
  label: z.string().min(1).max(40),
  kind: z.enum(['boolean', 'number', 'scale', 'select', 'date', 'text', 'markdown', 'currency']),
  unit: z.string().max(16).optional(),
  options: z.array(z.string().max(32)).max(16).optional(),
  required: z.boolean().optional(),
});
export type CustomField = z.infer<typeof CustomFieldSchema>;

export const CustomModuleDefinitionSchema = z.object({
  id: z.string().regex(/^custom_[a-z0-9_]{2,24}$/),
  displayName: z.string().min(1).max(48),
  shortDescription: z.string().max(160).default(''),
  icon: z.string().max(32).default('sparkles'),
  areaId: z.string().max(32).default('growth'),
  cadence: z.enum(['daily_log', 'collection']).default('daily_log'),
  widgetStyle: z.enum(['counter', 'latest', 'sparkline']).default('counter'),
  primaryMetricField: z.string().max(24).optional(),
  fields: z.array(CustomFieldSchema).min(1).max(12),
  sharingTier: z.enum(['personal_only', 'circle_and_grant']).default('personal_only'),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});
export type CustomModuleDefinition = z.infer<typeof CustomModuleDefinitionSchema>;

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

export const ArtStyleSchema = z.enum(['natural', 'artistic', 'painting']);
/** `match` is written out, because a field that is left out of a patch would never be cleared. */
const FeelSchema = ArtStyleSchema.or(z.literal('match'));
/** What drifts through the scenery. Each part can be left out on its own. */
export const ArtLayerSchema = z.enum([
  'shore',
  'middle',
  'mist',
  'birds',
  'petals',
  'ripples',
  'borders',
  'ornaments',
  'drawings',
  'depth',
]);
export type ArtLayer = z.infer<typeof ArtLayerSchema>;

/** The hour at which each light begins when it follows the clock. Night lasts until morning. */
export const LightHoursSchema = z
  .object({
    morning: z.number().int().min(3).max(11),
    golden: z.number().int().min(12).max(21),
    evening: z.number().int().min(13).max(22),
    night: z.number().int().min(14).max(23),
  })
  .refine((h) => h.golden < h.evening && h.evening < h.night);
export type LightHours = z.infer<typeof LightHoursSchema>;

export const UserPreferencesSchema = BaseDocumentSchema.extend({
  uid: z.string().min(1),
  themeMode: ThemeModeSchema.default('system'),
  artWorld: z.enum(['letter', 'river', 'coast']).optional(),
  /** How every place is painted. Landscapes unless this says otherwise. */
  artStyle: ArtStyleSchema.optional(),
  /** Each part of the feel goes with the art style, unless someone picks another for it. */
  artColour: FeelSchema.optional(),
  artTexture: FeelSchema.optional(),
  artFrame: FeelSchema.optional(),
  artHidden: z.array(ArtLayerSchema).max(16).optional(),
  artMotion: z.enum(['flowing', 'slow', 'still']).optional(),
  lightHours: LightHoursSchema.optional(),
  immersion: z.number().int().min(0).max(100).optional(),
  glass: z.enum(['auto', 'light', 'full']).optional(),
  leftHand: z.boolean().optional(),
  horizonPinned: z.boolean().optional(),
  /** The small lanterns that explain things when asked. They are there unless this says otherwise. */
  tips: z.boolean().optional(),
  /** Whether the Living Dock steps back while someone works. It does unless this says otherwise. */
  dock: z.enum(['adaptive', 'expanded']).optional(),
  richness: z.enum(['paper', 'wash', 'full']).optional(),
  accent: AccentTokenSchema.default('sage'),
  surfaceStyle: SurfaceStyleSchema.default('linen'),
  density: DensityModeSchema.default('balanced'),
  fontScale: z.number().min(90).max(115).default(100),
  serifHeadings: z.boolean().default(true),
  weekStart: WeekStartSchema.default('monday'),
  backupReminderDays: z.number().int().min(0).max(365).default(30),
  lastBackupExportedAt: z.string().datetime().nullable().default(null),
  mobilePinnedTabs: z.array(z.string()).max(4).default(['dashboard']),
  bentoLayouts: ViewportLayoutsSchema.default({ desktop: [], tablet: [], mobile: [] }),
  activeSceneId: z.string().max(40).default('default'),
  scenes: z.array(SceneDefinitionSchema).default([]),
  lifeAreas: z.array(LifeAreaSchema).default([]),
  automations: z.array(AutomationRuleSchema).default([]),
  customModules: z.array(CustomModuleDefinitionSchema).default([]),
  autoPurgeExpiredTrash: z.boolean().default(false),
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

/** Version 4 covers all 16 built-in modules, Trifena Forge custom modules, Scenes, Areas & Automations. */
export const BackupArchiveV4Schema = BackupArchiveV2Schema.extend({
  format: z.literal('trifena-backup-v4'),
  schemaVersion: z.literal(4),
  data: BackupArchiveV2Schema.shape.data.extend({
    customPlugins: z.record(BackupPluginPayloadSchema).default({}),
  }),
});
export type BackupArchiveV4 = z.infer<typeof BackupArchiveV4Schema>;

/** Version 5 adds the yearly logs of modules and the monthly net worth. The layout is the same. */
export const BackupArchiveV5Schema = BackupArchiveV4Schema.extend({
  format: z.literal('trifena-backup-v5'),
  schemaVersion: z.literal(5),
});
export type BackupArchiveV5 = z.infer<typeof BackupArchiveV5Schema>;
/** The version this app writes. */
export type BackupArchive = BackupArchiveV5;
