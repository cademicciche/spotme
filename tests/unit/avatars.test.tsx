import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  AVATAR_BUCKET,
  AVATAR_CACHE_CONTROL,
  AVATAR_MAX_INPUT_BYTES,
  AVATAR_OUTPUT_SIZE,
  buildAvatarObjectPath,
  computeSquareCrop,
  extractAvatarStoragePath,
  processAvatarImage,
  validateAvatarFile,
} from '@/lib/avatars';

const {
  fromMock,
  storageFromMock,
  storageUploadMock,
  storageGetPublicUrlMock,
  storageRemoveMock,
  toastSuccessMock,
  toastErrorMock,
} = vi.hoisted(() => {
  const storageUploadMock = vi.fn();
  const storageGetPublicUrlMock = vi.fn();
  const storageRemoveMock = vi.fn();
  const storageFromMock = vi.fn(() => ({
    upload: storageUploadMock,
    getPublicUrl: storageGetPublicUrlMock,
    remove: storageRemoveMock,
  }));
  return {
    fromMock: vi.fn(),
    storageFromMock,
    storageUploadMock,
    storageGetPublicUrlMock,
    storageRemoveMock,
    toastSuccessMock: vi.fn(),
    toastErrorMock: vi.fn(),
  };
});

vi.mock('@/lib/supabase', () => ({
  supabase: {
    from: fromMock,
    storage: {
      from: storageFromMock,
    },
  },
  isSupabaseConfigured: true,
  getAppOrigin: () => 'http://localhost:5173',
}));

vi.mock('sonner', () => ({
  toast: {
    success: toastSuccessMock,
    error: toastErrorMock,
  },
}));

import { UserAvatar } from '@/components/ui/feedback';
import { AvatarUploader } from '@/components/profile/AvatarUploader';
import { SettingsAndProfilePage } from '@/pages/SettingsAndProfilePage';
import { useProfilesStore } from '@/stores';
import type { Profile } from '@/types/database';

const trainerProfile: Profile = {
  id: 'trainer-1',
  role: 'trainer',
  email: 'coach@spotme.app',
  full_name: 'Alex Coach',
  avatar_url: null,
  bio: 'Strength coach',
  goals: '',
  timezone: 'America/New_York',
  preferred_unit: 'lb',
  height_cm: null,
  onboarding_completed: true,
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
};

const clientProfile: Profile = {
  id: 'client-1',
  role: 'client',
  email: 'jordan@spotme.app',
  full_name: 'Jordan Lee',
  avatar_url:
    'https://demo.supabase.co/storage/v1/object/public/avatars/client-1/existing-avatar.webp',
  bio: '',
  goals: 'Run a 5K',
  timezone: 'America/New_York',
  preferred_unit: 'lb',
  height_cm: null,
  onboarding_completed: true,
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
};

let activeAuthProfile: Profile = trainerProfile;
const refreshProfileMock = vi.fn().mockResolvedValue(null);

vi.mock('@/features/auth/AuthContext', () => ({
  useAuth: () => ({
    profile: activeAuthProfile,
    refreshProfile: refreshProfileMock,
    signOut: vi.fn().mockResolvedValue(undefined),
  }),
}));

vi.mock('@/hooks/useTheme', () => ({
  useTheme: () => ({
    theme: 'light',
    resolvedTheme: 'light',
    setTheme: vi.fn(),
    toggleTheme: vi.fn(),
  }),
}));

vi.mock('@/components/pwa/PwaInstallGuide', () => ({
  PwaInstallGuide: () => <div data-testid="pwa-guide" />,
}));

function createQueryBuilder(result: { data?: unknown; error?: unknown }) {
  const builder: Record<string, unknown> = {};
  for (const method of ['select', 'update', 'eq']) {
    builder[method] = vi.fn(() => builder);
  }
  builder.single = vi.fn(() => Promise.resolve(result));
  builder.maybeSingle = vi.fn(() => Promise.resolve(result));
  return builder;
}

function mockCanvasPipeline(opts?: {
  width?: number;
  height?: number;
  webpSupported?: boolean;
}) {
  const width = opts?.width ?? 1200;
  const height = opts?.height ?? 800;
  const webpSupported = opts?.webpSupported ?? true;

  const drawImage = vi.fn();
  const close = vi.fn();

  vi.stubGlobal(
    'createImageBitmap',
    vi.fn().mockResolvedValue({ width, height, close })
  );

  const getContextSpy = vi
    .spyOn(HTMLCanvasElement.prototype, 'getContext')
    .mockReturnValue({
      imageSmoothingEnabled: false,
      imageSmoothingQuality: 'low',
      drawImage,
    } as unknown as CanvasRenderingContext2D);

  const toBlobSpy = vi
    .spyOn(HTMLCanvasElement.prototype, 'toBlob')
    .mockImplementation((callback, mimeType) => {
      if (mimeType === 'image/webp') {
        if (webpSupported) {
          callback(new Blob(['webp-bytes'], { type: 'image/webp' }));
        } else {
          // Simulate browser returning PNG fallback when WebP encode unsupported
          callback(new Blob(['png-bytes'], { type: 'image/png' }));
        }
        return;
      }
      callback(new Blob(['jpeg-bytes'], { type: 'image/jpeg' }));
    });

  return { drawImage, close, getContextSpy, toBlobSpy };
}

describe('Avatar utilities', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('validates allowed MIME types and file size limits', () => {
    const validJpg = new File(['abc'], 'photo.jpg', { type: 'image/jpeg' });
    const validPng = new File(['abc'], 'photo.png', { type: 'image/png' });
    const validWebp = new File(['abc'], 'photo.webp', { type: 'image/webp' });
    expect(validateAvatarFile(validJpg)).toBeNull();
    expect(validateAvatarFile(validPng)).toBeNull();
    expect(validateAvatarFile(validWebp)).toBeNull();

    const svgFile = new File(['<svg></svg>'], 'xss.svg', { type: 'image/svg+xml' });
    expect(validateAvatarFile(svgFile)).toMatch(/JPG, PNG, or WebP/i);

    const gifFile = new File(['gif'], 'anim.gif', { type: 'image/gif' });
    expect(validateAvatarFile(gifFile)).toMatch(/JPG, PNG, or WebP/i);

    const emptyFile = new File([], 'empty.jpg', { type: 'image/jpeg' });
    expect(validateAvatarFile(emptyFile)).toMatch(/empty/i);

    const hugeFile = new File(['x'], 'huge.jpg', { type: 'image/jpeg' });
    Object.defineProperty(hugeFile, 'size', { value: AVATAR_MAX_INPUT_BYTES + 1 });
    expect(validateAvatarFile(hugeFile)).toMatch(/10 MB/i);
  });

  it('computes centered square crop coordinates', () => {
    expect(computeSquareCrop(1200, 800)).toEqual({ sx: 200, sy: 0, sSize: 800 });
    expect(computeSquareCrop(600, 1000)).toEqual({ sx: 0, sy: 200, sSize: 600 });
    expect(computeSquareCrop(512, 512)).toEqual({ sx: 0, sy: 0, sSize: 512 });
  });

  it('extracts storage paths from Supabase public avatar URLs and rejects invalid URLs', () => {
    expect(
      extractAvatarStoragePath(
        'https://abc.supabase.co/storage/v1/object/public/avatars/user-1/avatar-123.webp?v=1'
      )
    ).toBe('user-1/avatar-123.webp');

    expect(extractAvatarStoragePath('https://cdn.example.com/photo.jpg')).toBeNull();
    expect(
      extractAvatarStoragePath(
        'https://abc.supabase.co/storage/v1/object/public/avatars/user-1/../other/a.webp'
      )
    ).toBeNull();
    expect(extractAvatarStoragePath(null)).toBeNull();
  });

  it('builds owner-scoped immutable object paths', () => {
    const path = buildAvatarObjectPath('user-abc', 'webp');
    expect(path).toMatch(/^user-abc\/[a-z0-9-]+\.webp$/i);
  });

  it('processes images to 512x512 WebP with centered crop and falls back to JPEG when needed', async () => {
    const { drawImage, close } = mockCanvasPipeline({
      width: 1200,
      height: 800,
      webpSupported: true,
    });
    const file = new File(['raw'], 'selfie.jpg', { type: 'image/jpeg' });

    const processed = await processAvatarImage(file);
    expect(processed.contentType).toBe('image/webp');
    expect(processed.extension).toBe('webp');
    expect(drawImage).toHaveBeenCalledWith(
      expect.anything(),
      200,
      0,
      800,
      800,
      0,
      0,
      AVATAR_OUTPUT_SIZE,
      AVATAR_OUTPUT_SIZE
    );
    expect(close).toHaveBeenCalled();

    vi.restoreAllMocks();
    mockCanvasPipeline({ width: 800, height: 800, webpSupported: false });
    const fallback = await processAvatarImage(file);
    expect(fallback.contentType).toBe('image/jpeg');
    expect(fallback.extension).toBe('jpg');
  });
});

describe('profilesStore avatar upload & removal', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useProfilesStore.getState().reset();
    mockCanvasPipeline();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('uploads processed WebP to avatars bucket, updates profile, and deletes previous object', async () => {
    useProfilesStore.getState().upsertLocalProfile(clientProfile);

    storageUploadMock.mockResolvedValueOnce({ data: { path: 'client-1/new.webp' }, error: null });
    storageGetPublicUrlMock.mockImplementation((path: string) => ({
      data: {
        publicUrl: `https://demo.supabase.co/storage/v1/object/public/avatars/${path}`,
      },
    }));
    storageRemoveMock.mockResolvedValueOnce({ data: [], error: null });

    let capturedUrl = '';
    fromMock.mockImplementationOnce(() => ({
      update: vi.fn((patch: { avatar_url: string }) => {
        capturedUrl = patch.avatar_url;
        return createQueryBuilder({
          data: { ...clientProfile, avatar_url: patch.avatar_url },
          error: null,
        });
      }),
    }));

    const file = new File(['img-data'], 'avatar.png', { type: 'image/png' });
    const updated = await useProfilesStore.getState().uploadAvatar('client-1', file);

    expect(storageFromMock).toHaveBeenCalledWith(AVATAR_BUCKET);
    expect(storageUploadMock).toHaveBeenCalledWith(
      expect.stringMatching(/^client-1\/.+\.webp$/),
      expect.any(Blob),
      expect.objectContaining({
        contentType: 'image/webp',
        cacheControl: AVATAR_CACHE_CONTROL,
        upsert: false,
      })
    );
    expect(updated.avatar_url).toBe(capturedUrl);
    expect(useProfilesStore.getState().byId['client-1'].avatar_url).toBe(capturedUrl);
    expect(storageRemoveMock).toHaveBeenCalledWith(['client-1/existing-avatar.webp']);
  });

  it('cleans up newly uploaded object if profiles DB update fails', async () => {
    storageUploadMock.mockResolvedValueOnce({ data: { path: 'trainer-1/new.webp' }, error: null });
    storageGetPublicUrlMock.mockImplementation((path: string) => ({
      data: {
        publicUrl: `https://demo.supabase.co/storage/v1/object/public/avatars/${path}`,
      },
    }));
    storageRemoveMock.mockResolvedValueOnce({ data: [], error: null });
    fromMock.mockReturnValueOnce(
      createQueryBuilder({ data: null, error: { message: 'DB write failed' } })
    );

    const file = new File(['img-data'], 'avatar.jpg', { type: 'image/jpeg' });
    await expect(
      useProfilesStore.getState().uploadAvatar('trainer-1', file, null)
    ).rejects.toBeTruthy();

    expect(storageRemoveMock).toHaveBeenCalledWith([
      expect.stringMatching(/^trainer-1\/.+\.webp$/),
    ]);
    expect(useProfilesStore.getState().uploadingAvatar).toBe(false);
  });

  it('removes avatar_url from profile and deletes storage object', async () => {
    useProfilesStore.getState().upsertLocalProfile(clientProfile);
    fromMock.mockReturnValueOnce(
      createQueryBuilder({
        data: { ...clientProfile, avatar_url: null },
        error: null,
      })
    );
    storageRemoveMock.mockResolvedValueOnce({ data: [], error: null });

    const updated = await useProfilesStore.getState().removeAvatar('client-1');
    expect(updated.avatar_url).toBeNull();
    expect(useProfilesStore.getState().byId['client-1'].avatar_url).toBeNull();
    expect(storageRemoveMock).toHaveBeenCalledWith(['client-1/existing-avatar.webp']);
  });
});

describe('Avatar UI & fallback behavior', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useProfilesStore.getState().reset();
    mockCanvasPipeline();
    if (!URL.createObjectURL) {
      Object.defineProperty(URL, 'createObjectURL', {
        writable: true,
        value: vi.fn(() => 'blob:preview'),
      });
    }
    if (!URL.revokeObjectURL) {
      Object.defineProperty(URL, 'revokeObjectURL', {
        writable: true,
        value: vi.fn(),
      });
    }
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('UserAvatar falls back to initials on image load error and resets on new avatarUrl', () => {
    const { rerender } = render(
      <UserAvatar name="Alex Coach" avatarUrl="https://example.com/broken.webp" />
    );

    const img = screen.getByRole('img', { name: 'Alex Coach' });
    fireEvent.error(img);

    expect(screen.queryByRole('img')).not.toBeInTheDocument();
    expect(screen.getByText('AC')).toBeInTheDocument();

    rerender(<UserAvatar name="Alex Coach" avatarUrl="https://example.com/fixed.webp" />);
    expect(screen.getByRole('img', { name: 'Alex Coach' })).toHaveAttribute(
      'src',
      'https://example.com/fixed.webp'
    );
  });

  it('allows trainers to upload an avatar in SettingsAndProfilePage and rejects SVG files', async () => {
    activeAuthProfile = trainerProfile;
    const uploadSpy = vi.spyOn(useProfilesStore.getState(), 'uploadAvatar').mockResolvedValue({
      ...trainerProfile,
      avatar_url: 'https://demo.supabase.co/storage/v1/object/public/avatars/trainer-1/new.webp',
    });

    render(
      <MemoryRouter>
        <SettingsAndProfilePage />
      </MemoryRouter>
    );

    const input = screen.getByLabelText(/choose profile photo file/i) as HTMLInputElement;

    // Invalid SVG rejected without calling store
    const svg = new File(['<svg/>'], 'bad.svg', { type: 'image/svg+xml' });
    fireEvent.change(input, { target: { files: [svg] } });
    expect(await screen.findByRole('alert')).toHaveTextContent(/JPG, PNG, or WebP/i);
    expect(uploadSpy).not.toHaveBeenCalled();

    // Valid JPEG triggers upload and refreshes auth profile
    const valid = new File(['jpeg'], 'coach.jpg', { type: 'image/jpeg' });
    fireEvent.change(input, { target: { files: [valid] } });

    await waitFor(() => {
      expect(uploadSpy).toHaveBeenCalledWith('trainer-1', valid, null);
    });
    expect(refreshProfileMock).toHaveBeenCalled();
    expect(toastSuccessMock).toHaveBeenCalledWith('Profile photo updated');
  });

  it('allows clients to change or remove their existing avatar in SettingsAndProfilePage', async () => {
    const user = userEvent.setup();
    activeAuthProfile = clientProfile;
    const removeSpy = vi.spyOn(useProfilesStore.getState(), 'removeAvatar').mockResolvedValue({
      ...clientProfile,
      avatar_url: null,
    });

    render(
      <MemoryRouter>
        <SettingsAndProfilePage />
      </MemoryRouter>
    );

    expect(screen.getByRole('button', { name: /change photo/i })).toBeInTheDocument();
    const removeBtn = screen.getByRole('button', { name: /remove/i });
    await user.click(removeBtn);

    await waitFor(() => {
      expect(removeSpy).toHaveBeenCalledWith('client-1', clientProfile.avatar_url);
    });
    expect(refreshProfileMock).toHaveBeenCalled();
    expect(toastSuccessMock).toHaveBeenCalledWith('Profile photo removed');
  });

  it('AvatarUploader hides Remove button when user has no avatar', () => {
    render(<AvatarUploader userId="u-1" name="Sam Patel" avatarUrl={null} />);
    expect(screen.getByRole('button', { name: /upload photo/i })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /remove/i })).not.toBeInTheDocument();
  });
});
