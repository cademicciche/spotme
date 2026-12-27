import { useEffect, useRef, useState } from 'react';
import { Camera, Loader2, Trash2, Upload } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { UserAvatar } from '@/components/ui/feedback';
import { AVATAR_ACCEPT_ATTR, validateAvatarFile } from '@/lib/avatars';
import { cn } from '@/lib/utils';
import { useProfilesStore } from '@/stores';

interface AvatarUploaderProps {
  userId: string;
  name: string;
  avatarUrl?: string | null;
  onUpdated?: () => void | Promise<void>;
  size?: 'lg' | 'xl';
  className?: string;
}

export function AvatarUploader({
  userId,
  name,
  avatarUrl,
  onUpdated,
  size = 'xl',
  className,
}: AvatarUploaderProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const uploadingAvatar = useProfilesStore((s) => s.uploadingAvatar);
  const uploadAvatar = useProfilesStore((s) => s.uploadAvatar);
  const removeAvatar = useProfilesStore((s) => s.removeAvatar);

  useEffect(() => {
    return () => {
      if (previewUrl) {
        URL.revokeObjectURL(previewUrl);
      }
    };
  }, [previewUrl]);

  const handleOpenPicker = () => {
    if (uploadingAvatar) return;
    setErrorMsg(null);
    inputRef.current?.click();
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    // Reset value so picking the same file again still triggers onChange
    e.target.value = '';
    if (!file) return;

    const validationError = validateAvatarFile(file);
    if (validationError) {
      setErrorMsg(validationError);
      toast.error(validationError);
      return;
    }

    setErrorMsg(null);
    const localPreview =
      typeof URL.createObjectURL === 'function' ? URL.createObjectURL(file) : null;
    if (localPreview) {
      setPreviewUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return localPreview;
      });
    }

    try {
      await uploadAvatar(userId, file, avatarUrl);
      await onUpdated?.();
      toast.success('Profile photo updated');
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to upload profile photo';
      setErrorMsg(message);
      toast.error(message);
    } finally {
      setPreviewUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return null;
      });
    }
  };

  const handleRemove = async () => {
    if (uploadingAvatar || !avatarUrl) return;
    setErrorMsg(null);
    try {
      await removeAvatar(userId, avatarUrl);
      await onUpdated?.();
      toast.success('Profile photo removed');
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to remove profile photo';
      setErrorMsg(message);
      toast.error(message);
    }
  };

  const displayedUrl = previewUrl ?? avatarUrl;

  return (
    <div className={cn('flex flex-wrap items-center gap-4', className)}>
      <div className="relative shrink-0">
        <button
          type="button"
          onClick={handleOpenPicker}
          disabled={uploadingAvatar}
          aria-label={avatarUrl ? 'Change profile photo' : 'Upload profile photo'}
          className="group relative block rounded-full focus:outline-hidden focus-visible:ring-2 focus-visible:ring-primary/50 focus-visible:ring-offset-2 disabled:cursor-not-allowed"
        >
          <UserAvatar name={name} avatarUrl={displayedUrl} size={size} />
          <span
            aria-hidden="true"
            className={cn(
              'absolute inset-0 flex items-center justify-center rounded-full bg-black/45 text-white transition-opacity',
              uploadingAvatar
                ? 'opacity-100'
                : 'opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100'
            )}
          >
            {uploadingAvatar ? (
              <Loader2 className="size-5 animate-spin" />
            ) : (
              <Camera className="size-5" />
            )}
          </span>
          <span
            aria-hidden="true"
            className="absolute -bottom-0.5 -right-0.5 flex size-7 items-center justify-center rounded-full border-2 border-card bg-primary text-primary-foreground shadow-xs"
          >
            {uploadingAvatar ? (
              <Loader2 className="size-3.5 animate-spin" />
            ) : (
              <Camera className="size-3.5" />
            )}
          </span>
        </button>

        <input
          ref={inputRef}
          type="file"
          accept={AVATAR_ACCEPT_ATTR}
          onChange={handleFileChange}
          disabled={uploadingAvatar}
          aria-label="Choose profile photo file"
          className="sr-only"
        />
      </div>

      <div className="min-w-0 flex-1 space-y-1.5">
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleOpenPicker}
            disabled={uploadingAvatar}
          >
            {uploadingAvatar ? (
              <>
                <Loader2 className="size-3.5 animate-spin" /> Uploading...
              </>
            ) : (
              <>
                <Upload className="size-3.5" /> {avatarUrl ? 'Change photo' : 'Upload photo'}
              </>
            )}
          </Button>

          {avatarUrl && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={handleRemove}
              disabled={uploadingAvatar}
              className="text-muted-foreground-1 hover:text-destructive"
            >
              <Trash2 className="size-3.5" /> Remove
            </Button>
          )}
        </div>

        <p className="text-xs text-muted-foreground-1">
          JPG, PNG, or WebP up to 10 MB. Automatically cropped to a square.
        </p>

        {errorMsg && (
          <p role="alert" className="text-xs font-medium text-destructive">
            {errorMsg}
          </p>
        )}
      </div>
    </div>
  );
}
