import { useEffect, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Bookmark,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  Lock,
  MoreVertical,
  Pause,
  Play,
  PlusSquare,
  Share,
  Smartphone,
  X,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { usePwaInstall } from '@/hooks/usePwaInstall';
import { cn } from '@/lib/utils';
import { toast } from 'sonner';

export type InstallGuidePlatform = 'ios' | 'android';

interface StepMeta {
  title: string;
  description: string;
}

const IOS_STEPS: readonly StepMeta[] = [
  {
    title: 'Tap the Share button',
    description: 'Open SpotMe in Safari and tap the Share icon at the bottom of your screen.',
  },
  {
    title: 'Select "Add to Home Screen"',
    description: 'Scroll down the share sheet and tap Add to Home Screen.',
  },
  {
    title: 'Tap "Add" to finish',
    description: 'Confirm the name and tap Add — SpotMe launches full-screen from your Home Screen.',
  },
];

const ANDROID_STEPS: readonly StepMeta[] = [
  {
    title: 'Tap the browser menu (⋮)',
    description: 'Open SpotMe in Chrome and tap the three-dot menu in the top-right corner.',
  },
  {
    title: 'Tap "Install app"',
    description: 'Choose Install app (or Add to Home screen) from the Chrome menu.',
  },
  {
    title: 'Confirm "Install"',
    description: 'Tap Install in the prompt — SpotMe is added to your home screen and app drawer.',
  },
];

const STEP_DURATION_MS = 3800;

function TapRipple({ className }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        'pointer-events-none relative inline-flex size-6 items-center justify-center',
        className
      )}
    >
      <span className="pwa-tap-ripple absolute inset-0 rounded-full bg-primary/45" />
      <span className="pwa-tap-dot relative size-3 rounded-full border-2 border-white bg-primary shadow-sm" />
    </span>
  );
}

function PhoneStage({
  platform,
  step,
}: {
  platform: InstallGuidePlatform;
  step: number;
}) {
  const isIos = platform === 'ios';

  return (
    <div
      aria-label={`${isIos ? 'iOS Safari' : 'Android Chrome'} step ${step + 1} visual animation`}
      className="relative mx-auto flex h-[248px] w-full max-w-[272px] flex-col overflow-hidden rounded-[28px] border-[3px] border-foreground/20 bg-background-1 shadow-md select-none"
    >
      {/* Top Phone Hardware Bar */}
      <div className="flex h-6 shrink-0 items-center justify-between bg-navbar px-4 text-[10px] font-bold text-muted-foreground-1">
        <span>9:41</span>
        {isIos ? (
          <span
            aria-hidden="true"
            className="h-3.5 w-16 rounded-full bg-foreground/85"
          />
        ) : (
          <span
            aria-hidden="true"
            className="size-2.5 rounded-full bg-foreground/70"
          />
        )}
        <span>5G</span>
      </div>

      {/* Android Chrome Address Bar */}
      {!isIos && (
        <div className="relative z-20 flex h-10 shrink-0 items-center justify-between gap-2 border-b border-line-2 bg-card px-2.5">
          <div className="flex flex-1 items-center gap-1.5 rounded-full bg-surface px-2.5 py-1 text-[11px] font-medium text-muted-foreground-1">
            <Lock className="size-3 shrink-0 text-emerald-600" />
            <span className="truncate">spotme.app</span>
          </div>
          <div className="relative flex items-center">
            <span
              className={cn(
                'inline-flex size-7 items-center justify-center rounded-full transition-colors',
                step === 0
                  ? 'bg-primary/15 text-primary ring-2 ring-primary/40'
                  : 'text-muted-foreground-2'
              )}
            >
              <MoreVertical className="size-4" />
            </span>
            {step === 0 && (
              <span className="absolute -bottom-1 -right-0.5">
                <TapRipple />
              </span>
            )}
          </div>
        </div>
      )}

      {/* Main Screen Content Area */}
      <div className="relative flex flex-1 flex-col overflow-hidden bg-background-1 p-3">
        {/* Mini SpotMe App Preview Background */}
        <div className="space-y-2 opacity-85">
          <div className="flex items-center gap-2">
            <img
              src="/branding/splash-logo.webp"
              alt=""
              className="size-6 rounded-md object-cover"
            />
            <span className="font-display text-xs font-extrabold text-foreground">
              Spot<span className="text-primary">Me</span>
            </span>
          </div>
          <div className="rounded-xl border border-line-2 bg-card p-2.5">
            <div className="h-2 w-16 rounded-full bg-primary/35" />
            <div className="mt-1.5 h-2.5 w-32 rounded-full bg-foreground/20" />
            <div className="mt-2.5 h-6 w-full rounded-lg bg-primary/90" />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div className="h-11 rounded-xl border border-line-2 bg-card" />
            <div className="h-11 rounded-xl border border-line-2 bg-card" />
          </div>
        </div>

        {/* === iOS ANIMATED STEP OVERLAYS === */}
        {isIos && step === 0 && (
          <div
            key="ios-0"
            className="pointer-events-none absolute inset-x-0 bottom-2 flex flex-col items-center"
          >
            <span className="rounded-full bg-primary px-2.5 py-0.5 text-[10px] font-bold text-primary-foreground shadow-sm">
              Tap Share
            </span>
            <ArrowDown className="pwa-bounce-down mt-0.5 size-4 text-primary" />
          </div>
        )}

        {isIos && step === 1 && (
          <div
            key="ios-1"
            className="pwa-sheet-up absolute inset-x-2 bottom-2 z-20 rounded-2xl border border-overlay-line bg-overlay p-2.5 shadow-xl"
          >
            <div className="mx-auto mb-2 h-1 w-8 rounded-full bg-border" />
            <div className="space-y-1">
              <div className="flex items-center justify-between rounded-lg px-2 py-1 text-[11px] text-muted-foreground-1">
                <span>Copy Link</span>
                <Copy className="size-3" />
              </div>
              <div className="relative flex items-center justify-between rounded-xl border border-primary/40 bg-primary/12 px-2.5 py-2 text-[11px] font-bold text-primary">
                <span>Add to Home Screen</span>
                <span className="relative inline-flex items-center">
                  <PlusSquare className="size-4" />
                  <TapRipple className="absolute -right-2 -top-2" />
                </span>
              </div>
              <div className="flex items-center justify-between rounded-lg px-2 py-1 text-[11px] text-muted-foreground-1">
                <span>Add Bookmark</span>
                <Bookmark className="size-3" />
              </div>
            </div>
          </div>
        )}

        {isIos && step === 2 && (
          <div
            key="ios-2"
            className="pwa-sheet-up absolute inset-x-2 bottom-2 z-20 rounded-2xl border border-overlay-line bg-overlay p-3 shadow-xl"
          >
            <div className="mb-2.5 flex items-center justify-between border-b border-overlay-divider pb-2 text-[11px]">
              <span className="text-muted-foreground-1">Cancel</span>
              <span className="font-bold text-foreground">Add to Home Screen</span>
              <span className="relative inline-flex items-center rounded-md bg-primary/15 px-2 py-0.5 font-extrabold text-primary">
                Add
                <TapRipple className="absolute -right-2 -top-2" />
              </span>
            </div>
            <div className="flex items-center gap-3 rounded-xl bg-background-1 p-2.5">
              <img
                src="/branding/splash-logo.webp"
                alt="SpotMe icon"
                className="pwa-icon-pop size-11 rounded-xl object-cover shadow-sm"
              />
              <div className="min-w-0">
                <p className="text-xs font-extrabold text-foreground">SpotMe</p>
                <p className="truncate text-[10px] text-muted-foreground-1">
                  https://spotme.app
                </p>
              </div>
            </div>
          </div>
        )}

        {/* === ANDROID ANIMATED STEP OVERLAYS === */}
        {!isIos && step === 0 && (
          <div
            key="and-0"
            className="pointer-events-none absolute right-2 top-1.5 flex flex-col items-end"
          >
            <ArrowUp className="pwa-bounce-up mr-1 size-4 text-primary" />
            <span className="mt-0.5 rounded-full bg-primary px-2.5 py-0.5 text-[10px] font-bold text-primary-foreground shadow-sm">
              Tap Menu ⋮
            </span>
          </div>
        )}

        {!isIos && step === 1 && (
          <div
            key="and-1"
            className="pwa-menu-drop absolute right-2 top-1.5 z-20 w-44 rounded-xl border border-overlay-line bg-overlay p-1.5 shadow-xl"
          >
            <div className="rounded-lg px-2.5 py-1.5 text-[11px] text-muted-foreground-1">
              Share…
            </div>
            <div className="relative flex items-center justify-between rounded-lg border border-primary/40 bg-primary/12 px-2.5 py-2 text-[11px] font-bold text-primary">
              <span className="flex items-center gap-1.5">
                <Download className="size-3.5" />
                Install app
              </span>
              <TapRipple className="-mr-1" />
            </div>
            <div className="rounded-lg px-2.5 py-1.5 text-[11px] text-muted-foreground-1">
              Desktop site
            </div>
          </div>
        )}

        {!isIos && step === 2 && (
          <div
            key="and-2"
            className="pwa-sheet-up absolute inset-x-2 bottom-2 z-20 rounded-2xl border border-overlay-line bg-overlay p-3 shadow-xl"
          >
            <div className="flex items-center gap-3">
              <img
                src="/branding/splash-logo.webp"
                alt="SpotMe icon"
                className="pwa-icon-pop size-11 rounded-xl object-cover shadow-sm"
              />
              <div className="min-w-0">
                <p className="text-xs font-extrabold text-foreground">Install SpotMe?</p>
                <p className="truncate text-[10px] text-muted-foreground-1">
                  spotme.app · Full-screen app
                </p>
              </div>
            </div>
            <div className="mt-3 flex items-center justify-end gap-2">
              <span className="px-2 py-1 text-[11px] font-medium text-muted-foreground-1">
                Cancel
              </span>
              <span className="relative inline-flex items-center rounded-full bg-primary px-3.5 py-1 text-[11px] font-extrabold text-primary-foreground shadow-xs">
                Install
                <TapRipple className="absolute -right-2 -top-2" />
              </span>
            </div>
          </div>
        )}
      </div>

      {/* iOS Safari Bottom Bar */}
      {isIos && (
        <div className="relative z-10 flex h-11 shrink-0 items-center justify-around border-t border-line-2 bg-card px-3 text-muted-foreground-1">
          <ChevronLeft className="size-4 opacity-50" />
          <ChevronRight className="size-4 opacity-35" />
          <div className="relative flex items-center justify-center">
            <span
              className={cn(
                'inline-flex size-8 items-center justify-center rounded-full transition-colors',
                step === 0
                  ? 'bg-primary/15 text-primary ring-2 ring-primary/40'
                  : 'text-muted-foreground-2'
              )}
            >
              <Share className="size-4" />
            </span>
            {step === 0 && (
              <span className="absolute -right-1 -top-1">
                <TapRipple />
              </span>
            )}
          </div>
          <Bookmark className="size-4 opacity-50" />
          <span className="inline-block size-3.5 rounded-[3px] border border-current opacity-50" />
        </div>
      )}
    </div>
  );
}

export function PwaInstallGuide({
  initialPlatform,
  className,
}: {
  initialPlatform?: InstallGuidePlatform;
  className?: string;
}) {
  const { platform, isInstalled, canNativePrompt, promptNativeInstall } = usePwaInstall();

  const defaultTab: InstallGuidePlatform =
    initialPlatform ?? (platform === 'android' ? 'android' : 'ios');

  const [selectedPlatform, setSelectedPlatform] = useState<InstallGuidePlatform>(defaultTab);
  const [activeStep, setActiveStep] = useState(0);
  const [isPlaying, setIsPlaying] = useState(true);
  const [installing, setInstalling] = useState(false);

  const steps = selectedPlatform === 'ios' ? IOS_STEPS : ANDROID_STEPS;

  useEffect(() => {
    if (!isPlaying) return;
    const id = window.setInterval(() => {
      setActiveStep((prev) => (prev + 1) % steps.length);
    }, STEP_DURATION_MS);
    return () => window.clearInterval(id);
  }, [isPlaying, steps.length, selectedPlatform]);

  const handleSelectPlatform = (next: InstallGuidePlatform) => {
    setSelectedPlatform(next);
    setActiveStep(0);
    setIsPlaying(true);
  };

  const handleSelectStep = (idx: number) => {
    setActiveStep(idx);
    setIsPlaying(false);
  };

  const handleNativeInstall = async () => {
    setInstalling(true);
    const outcome = await promptNativeInstall();
    setInstalling(false);
    if (outcome === 'accepted') {
      toast.success('SpotMe is installing to your device!');
    }
  };

  return (
    <div className={cn('space-y-4', className)}>
      {isInstalled && (
        <div className="flex items-center gap-2.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2.5 text-xs font-semibold text-emerald-800 dark:text-emerald-300">
          <CheckCircle2 className="size-4 shrink-0" />
          <span>SpotMe is already installed as an app on this device.</span>
        </div>
      )}

      {/* Platform Switcher: iOS (Safari) vs Android (Chrome) */}
      <div
        role="tablist"
        aria-label="Choose device platform"
        className="grid grid-cols-2 gap-1 rounded-xl bg-surface p-1"
      >
        <button
          type="button"
          role="tab"
          aria-selected={selectedPlatform === 'ios'}
          onClick={() => handleSelectPlatform('ios')}
          className={cn(
            'min-h-10 rounded-lg px-3 py-2 text-xs font-semibold transition-all cursor-pointer mobile:min-h-12 mobile:text-sm',
            selectedPlatform === 'ios'
              ? 'bg-layer text-primary shadow-2xs font-bold'
              : 'text-muted-foreground-1 hover:text-foreground'
          )}
        >
          iOS (Safari)
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={selectedPlatform === 'android'}
          onClick={() => handleSelectPlatform('android')}
          className={cn(
            'min-h-10 rounded-lg px-3 py-2 text-xs font-semibold transition-all cursor-pointer mobile:min-h-12 mobile:text-sm',
            selectedPlatform === 'android'
              ? 'bg-layer text-primary shadow-2xs font-bold'
              : 'text-muted-foreground-1 hover:text-foreground'
          )}
        >
          Android (Chrome)
        </button>
      </div>

      {/* Optional 1-Tap Native Install CTA when browser exposes beforeinstallprompt */}
      {canNativePrompt && selectedPlatform === 'android' && !isInstalled && (
        <Button
          size="lg"
          className="w-full"
          disabled={installing}
          onClick={handleNativeInstall}
        >
          <Download className="size-4.5" />
          {installing ? 'Opening installer...' : 'Install SpotMe App Now'}
        </Button>
      )}

      {/* Animated Phone Walkthrough Stage */}
      <div className="rounded-2xl border border-line-2 bg-background-1/60 px-4 py-4">
        <PhoneStage platform={selectedPlatform} step={activeStep} />

        {/* Playback Controls */}
        <div className="mt-3 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setIsPlaying((p) => !p)}
            aria-label={isPlaying ? 'Pause walkthrough animation' : 'Play walkthrough animation'}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-line-2 bg-card px-2.5 text-xs font-semibold text-muted-foreground-2 hover:text-foreground cursor-pointer mobile:min-h-11 mobile:px-3"
          >
            {isPlaying ? <Pause className="size-3.5" /> : <Play className="size-3.5" />}
            {isPlaying ? 'Pause' : 'Auto-play'}
          </button>

          <div className="flex items-center gap-1.5">
            {steps.map((_, idx) => (
              <button
                key={idx}
                type="button"
                aria-label={`Go to step ${idx + 1}`}
                onClick={() => handleSelectStep(idx)}
                className={cn(
                  'h-2 rounded-full transition-all cursor-pointer',
                  activeStep === idx ? 'w-6 bg-primary' : 'w-2 bg-line-3 hover:bg-line-4'
                )}
              />
            ))}
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              aria-label="Previous step"
              onClick={() =>
                handleSelectStep((activeStep - 1 + steps.length) % steps.length)
              }
              className="inline-flex size-9 items-center justify-center rounded-lg border border-line-2 bg-card text-foreground hover:bg-layer-hover cursor-pointer mobile:size-11"
            >
              <ChevronLeft className="size-4" />
            </button>
            <button
              type="button"
              aria-label="Next step"
              onClick={() => handleSelectStep((activeStep + 1) % steps.length)}
              className="inline-flex size-9 items-center justify-center rounded-lg border border-line-2 bg-card text-foreground hover:bg-layer-hover cursor-pointer mobile:size-11"
            >
              <ChevronRight className="size-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Interactive Numbered Steps */}
      <ol className="space-y-2">
        {steps.map((step, idx) => {
          const isCurrent = activeStep === idx;
          return (
            <li key={`${selectedPlatform}-${idx}`}>
              <button
                type="button"
                onClick={() => handleSelectStep(idx)}
                aria-current={isCurrent ? 'step' : undefined}
                className={cn(
                  'relative w-full overflow-hidden rounded-xl border p-3.5 text-left transition-all cursor-pointer',
                  isCurrent
                    ? 'border-primary/45 bg-primary/8 shadow-2xs'
                    : 'border-line-2 bg-card hover:border-line-3'
                )}
              >
                <div className="flex items-start gap-3">
                  <span
                    className={cn(
                      'inline-flex size-7 shrink-0 items-center justify-center rounded-full text-xs font-extrabold transition-colors',
                      isCurrent
                        ? 'bg-primary text-primary-foreground'
                        : 'bg-surface text-muted-foreground-1'
                    )}
                  >
                    {idx + 1}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p
                      className={cn(
                        'text-sm font-bold leading-snug',
                        isCurrent ? 'text-foreground' : 'text-foreground/85'
                      )}
                    >
                      {step.title}
                    </p>
                    <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground-1">
                      {step.description}
                    </p>
                  </div>
                </div>
                {isCurrent && isPlaying && (
                  <span
                    key={`progress-${selectedPlatform}-${idx}`}
                    aria-hidden="true"
                    className="pwa-step-progress absolute bottom-0 left-0 h-0.5 w-full bg-primary"
                  />
                )}
              </button>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

export function PwaInstallDialog({
  open,
  onOpenChange,
  initialPlatform,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialPlatform?: InstallGuidePlatform;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <div className="flex items-center gap-2">
            <Badge>Mobile App</Badge>
            <DialogTitle>Install SpotMe</DialogTitle>
          </div>
          <DialogDescription>
            Add SpotMe to your Home Screen for full-screen, offline-ready workout logging.
          </DialogDescription>
        </DialogHeader>
        <PwaInstallGuide initialPlatform={initialPlatform} />
      </DialogContent>
    </Dialog>
  );
}

export function PwaInstallBanner({ onOpenGuide }: { onOpenGuide: () => void }) {
  const { isInstalled, bannerDismissed, dismissBanner, canNativePrompt, promptNativeInstall } =
    usePwaInstall();

  if (isInstalled || bannerDismissed) return null;

  const handleAction = async () => {
    if (canNativePrompt) {
      const outcome = await promptNativeInstall();
      if (outcome === 'accepted') {
        toast.success('SpotMe is installing to your device!');
        return;
      }
    }
    onOpenGuide();
  };

  return (
    <div
      role="region"
      aria-label="Install SpotMe app"
      className="flex items-center justify-between gap-2.5 border-b border-primary/20 bg-primary/8 px-3.5 py-2.5"
    >
      <div className="flex min-w-0 items-center gap-2.5">
        <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-2xs">
          <Smartphone className="size-4.5" />
        </span>
        <div className="min-w-0">
          <p className="truncate text-xs font-extrabold text-foreground">Install SpotMe App</p>
          <p className="truncate text-[11px] text-muted-foreground-1">
            Full-screen offline workout mode
          </p>
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-1.5">
        <button
          type="button"
          onClick={handleAction}
          className="inline-flex min-h-10 items-center gap-1 rounded-xl bg-primary px-3.5 text-xs font-bold text-primary-foreground shadow-2xs active:scale-95 cursor-pointer"
        >
          <Download className="size-3.5" />
          Install
        </button>
        <button
          type="button"
          onClick={dismissBanner}
          aria-label="Dismiss install banner"
          className="inline-flex size-10 items-center justify-center rounded-xl text-muted-foreground-1 active:bg-surface cursor-pointer"
        >
          <X className="size-4" />
        </button>
      </div>
    </div>
  );
}
