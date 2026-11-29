/**
 * Cloudinary Image Upload Service
 * Routes uploads to the server-side signed endpoint `/api/uploads/cloudinary`
 * (keeping CLOUDINARY_API_SECRET strictly on the server), with optional fallback
 * to a configured unsigned browser preset (`VITE_CLOUDINARY_CLOUD_NAME` + `VITE_CLOUDINARY_UPLOAD_PRESET`).
 */

export type CloudinaryFolder =
  | 'mastrotickets/events'
  | 'mastrotickets/tickets'
  | 'mastrotickets/concerts'
  | 'mastrotickets/packages';

export interface CloudinaryUploadResult {
  url: string;
  publicId: string;
  width?: number;
  height?: number;
  format?: string;
}

const MAX_IMAGE_BYTES = 10 * 1024 * 1024; // 10 MB
const ALLOWED_IMAGE_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/avif',
]);

// Held strictly in JS memory (never written to localStorage or sessionStorage)
let inMemoryAdminToken: string | null = null;
let inMemoryAdminEmail: string | null = null;

export function getInMemoryAdminToken(): string | null {
  return inMemoryAdminToken;
}

export function getInMemoryAdminEmail(): string | null {
  return inMemoryAdminEmail;
}

export function setInMemoryAdminSession(token: string | null, email: string | null): void {
  inMemoryAdminToken = token;
  inMemoryAdminEmail = email;
}

export interface AdminAuthServerStatus {
  configured: boolean;
  requiresClaim: boolean;
  defaultEmail: string;
  authenticated: boolean;
  adminEmail: string | null;
}

export async function checkAdminAuthStatus(): Promise<AdminAuthServerStatus> {
  try {
    const headers: Record<string, string> = {};
    if (inMemoryAdminToken) {
      headers.Authorization = `Bearer ${inMemoryAdminToken}`;
    }
    const res = await fetch('/api/admin/auth/status', { headers });
    if (res.ok) {
      const data = await res.json();
      return {
        configured: Boolean(data?.configured),
        requiresClaim: Boolean(data?.requiresClaim),
        defaultEmail: typeof data?.defaultEmail === 'string' ? data.defaultEmail : 'adminWebapp@mastrotickets.co',
        authenticated: Boolean(data?.authenticated),
        adminEmail: typeof data?.adminEmail === 'string' ? data.adminEmail : null,
      };
    }
  } catch {
    // Fallback if server status route is unreachable
  }
  return {
    configured: false,
    requiresClaim: true,
    defaultEmail: 'adminWebapp@mastrotickets.co',
    authenticated: Boolean(inMemoryAdminToken),
    adminEmail: inMemoryAdminEmail,
  };
}

export async function claimAdminCredentialsOnServer(
  email: string,
  password: string
): Promise<{ success: boolean; message: string; adminEmail?: string }> {
  try {
    const res = await fetch('/api/admin/auth/claim', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: email.trim(), password }),
    });
    const data = await res.json();
    if (res.ok && data?.success && typeof data?.token === 'string') {
      setInMemoryAdminSession(data.token, data.adminEmail || email.trim());
      return {
        success: true,
        message: data.message || 'Admin password claimed and verified on the server.',
        adminEmail: data.adminEmail || email.trim(),
      };
    }
    return {
      success: false,
      message: data?.message || 'Unable to claim admin credentials.',
    };
  } catch {
    return {
      success: false,
      message: 'Network error while connecting to server admin setup.',
    };
  }
}

export async function loginAdminWithServer(
  email: string,
  password: string
): Promise<{
  success: boolean;
  requiresClaim?: boolean;
  message: string;
  adminEmail?: string;
}> {
  try {
    const res = await fetch('/api/admin/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: email.trim(), password }),
    });
    const data = await res.json();
    if (res.ok && data?.success && typeof data?.token === 'string') {
      setInMemoryAdminSession(data.token, data.adminEmail || email.trim());
      return {
        success: true,
        message: data.message || 'Authenticated with server-verified admin session.',
        adminEmail: data.adminEmail || email.trim(),
      };
    }
    return {
      success: false,
      requiresClaim: Boolean(data?.requiresClaim || res.status === 428),
      message: data?.message || 'Invalid administrator email or password.',
    };
  } catch {
    return {
      success: false,
      message: 'Unable to reach server authentication endpoint.',
    };
  }
}

export async function exchangeFirebaseTokenForAdminSession(
  idToken: string
): Promise<{ success: boolean; adminEmail?: string }> {
  try {
    const res = await fetch('/api/admin/auth/firebase-session', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idToken }),
    });
    const data = await res.json();
    if (res.ok && data?.success && typeof data?.token === 'string') {
      setInMemoryAdminSession(data.token, data.adminEmail || null);
      return { success: true, adminEmail: data.adminEmail };
    }
  } catch {
    // Non-fatal
  }
  return { success: false };
}

export async function logoutAdminServerSession(): Promise<void> {
  const token = inMemoryAdminToken;
  setInMemoryAdminSession(null, null);
  if (!token) return;
  try {
    await fetch('/api/admin/auth/logout', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    });
  } catch {
    // Ignore network errors during logout
  }
}

export function validateImageFile(file: File): string | null {
  if (!ALLOWED_IMAGE_TYPES.has(file.type)) {
    return 'Unsupported image format. Please upload a JPG, PNG, WebP, or AVIF image.';
  }
  if (file.size > MAX_IMAGE_BYTES) {
    return 'Image file is too large. Maximum allowed size is 10 MB.';
  }
  return null;
}

export async function checkCloudinaryStatus(): Promise<{
  configured: boolean;
  mode: 'server_signed' | 'client_unsigned' | 'unconfigured';
}> {
  try {
    const res = await fetch('/api/uploads/cloudinary/status');
    if (res.ok) {
      const data = await res.json();
      if (data?.configured) {
        return { configured: true, mode: 'server_signed' };
      }
    }
  } catch {
    // Dev server proxy may not be running in purely static mode
  }

  const clientCloud = (import.meta.env.VITE_CLOUDINARY_CLOUD_NAME || '').trim();
  const clientPreset = (import.meta.env.VITE_CLOUDINARY_UPLOAD_PRESET || '').trim();
  if (clientCloud && clientPreset) {
    return { configured: true, mode: 'client_unsigned' };
  }

  return { configured: false, mode: 'unconfigured' };
}

export async function uploadImageToCloudinary(
  file: File,
  folder: CloudinaryFolder = 'mastrotickets/tickets'
): Promise<CloudinaryUploadResult> {
  const validationError = validateImageFile(file);
  if (validationError) {
    throw new Error(validationError);
  }

  // 1. Primary path: signed server-side upload via Express proxy (/api/uploads/cloudinary)
  const formData = new FormData();
  formData.append('file', file);
  formData.append('folder', folder);

  try {
    const headers: Record<string, string> = {};
    if (inMemoryAdminToken) {
      headers.Authorization = `Bearer ${inMemoryAdminToken}`;
    }
    const response = await fetch('/api/uploads/cloudinary', {
      method: 'POST',
      headers,
      body: formData,
    });

    const contentType = response.headers.get('content-type') || '';
    if (contentType.includes('application/json')) {
      const payload = await response.json();
      if (response.ok && payload?.url) {
        return {
          url: payload.url,
          publicId: payload.publicId || '',
          width: payload.width,
          height: payload.height,
          format: payload.format,
        };
      }
      // If server explicitly responded with a real error (not 404), check unsigned fallback only when unconfigured
      if (response.status !== 404 && response.status !== 503) {
        throw new Error(payload?.message || 'Cloudinary upload failed.');
      }
    }
  } catch (err) {
    // Fall through to unsigned preset only if configured, otherwise rethrow meaningful error
    const clientCloud = (import.meta.env.VITE_CLOUDINARY_CLOUD_NAME || '').trim();
    const clientPreset = (import.meta.env.VITE_CLOUDINARY_UPLOAD_PRESET || '').trim();
    if (!clientCloud || !clientPreset) {
      if (err instanceof Error) throw err;
      throw new Error(
        'Cloudinary is not configured yet. Please set CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, and CLOUDINARY_API_SECRET in environment secrets.'
      );
    }
  }

  // 2. Optional unsigned preset fallback for static deployments
  const cloudName = (import.meta.env.VITE_CLOUDINARY_CLOUD_NAME || '').trim();
  const uploadPreset = (import.meta.env.VITE_CLOUDINARY_UPLOAD_PRESET || '').trim();

  if (!cloudName || !uploadPreset) {
    throw new Error(
      'Cloudinary credentials are not configured on the server. Add CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, and CLOUDINARY_API_SECRET in Settings → Secrets.'
    );
  }

  const unsignedForm = new FormData();
  unsignedForm.append('file', file);
  unsignedForm.append('upload_preset', uploadPreset);
  unsignedForm.append('folder', folder);

  const cloudRes = await fetch(
    `https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/image/upload`,
    {
      method: 'POST',
      body: unsignedForm,
    }
  );

  const cloudJson = await cloudRes.json();
  if (!cloudRes.ok || !cloudJson?.secure_url) {
    throw new Error(cloudJson?.error?.message || 'Cloudinary unsigned upload failed.');
  }

  return {
    url: cloudJson.secure_url,
    publicId: cloudJson.public_id || '',
    width: cloudJson.width,
    height: cloudJson.height,
    format: cloudJson.format,
  };
}
