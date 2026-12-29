import { z } from 'zod';

export const PublicFirebaseConfigSchema = z.object({
  apiKey: z.string().min(1),
  authDomain: z.string().min(1),
  projectId: z.string().min(1),
  storageBucket: z.string().optional(),
  messagingSenderId: z.string().optional(),
  appId: z.string().min(1),
  useEmulators: z.boolean().optional(),
  authEmulatorHost: z.string().optional(),
  firestoreEmulatorHost: z.string().optional(),
});

export type PublicFirebaseConfig = z.infer<typeof PublicFirebaseConfigSchema>;

export const RuntimePublicConfigResponseSchema = z.object({
  mode: z.enum(['firebase', 'local-sandbox']),
  firebase: PublicFirebaseConfigSchema.nullable(),
});

export type RuntimePublicConfigResponse = z.infer<typeof RuntimePublicConfigResponseSchema>;

export function isPlaceholderValue(value: string | undefined): boolean {
  if (!value) return true;
  const trimmed = value.trim();
  return (
    trimmed.length === 0 ||
    trimmed.startsWith('your-') ||
    trimmed === '000000000000' ||
    trimmed.includes('0000000000000000000000')
  );
}

/**
 * Extracts ONLY safe public Firebase web app configuration from an env map.
 * Supports runtime Cloud Run env vars (`FIREBASE_*`) with fallback to `VITE_FIREBASE_*`.
 * Never reads or exposes private credentials or service account keys.
 */
export function extractPublicFirebaseConfig(
  env: Record<string, string | undefined>,
): PublicFirebaseConfig | null {
  const pick = (primary: string, fallback: string): string | undefined => {
    const val = env[primary]?.trim() || env[fallback]?.trim();
    return val && val.length > 0 ? val : undefined;
  };

  const apiKey = pick('FIREBASE_API_KEY', 'VITE_FIREBASE_API_KEY');
  const authDomain = pick('FIREBASE_AUTH_DOMAIN', 'VITE_FIREBASE_AUTH_DOMAIN');
  const projectId = pick('FIREBASE_PROJECT_ID', 'VITE_FIREBASE_PROJECT_ID');
  const appId = pick('FIREBASE_APP_ID', 'VITE_FIREBASE_APP_ID');

  if (
    isPlaceholderValue(apiKey) ||
    isPlaceholderValue(authDomain) ||
    isPlaceholderValue(projectId) ||
    isPlaceholderValue(appId)
  ) {
    return null;
  }

  const storageBucket = pick('FIREBASE_STORAGE_BUCKET', 'VITE_FIREBASE_STORAGE_BUCKET');
  const messagingSenderId = pick(
    'FIREBASE_MESSAGING_SENDER_ID',
    'VITE_FIREBASE_MESSAGING_SENDER_ID',
  );
  const useEmulatorsRaw = pick('USE_FIREBASE_EMULATORS', 'VITE_USE_FIREBASE_EMULATORS');
  const useEmulators = useEmulatorsRaw === 'true';

  return PublicFirebaseConfigSchema.parse({
    apiKey,
    authDomain,
    projectId,
    storageBucket: isPlaceholderValue(storageBucket) ? undefined : storageBucket,
    messagingSenderId: isPlaceholderValue(messagingSenderId) ? undefined : messagingSenderId,
    appId,
    useEmulators,
    authEmulatorHost: useEmulators
      ? pick('AUTH_EMULATOR_HOST', 'VITE_AUTH_EMULATOR_HOST')
      : undefined,
    firestoreEmulatorHost: useEmulators
      ? pick('FIRESTORE_EMULATOR_HOST', 'VITE_FIRESTORE_EMULATOR_HOST')
      : undefined,
  });
}
