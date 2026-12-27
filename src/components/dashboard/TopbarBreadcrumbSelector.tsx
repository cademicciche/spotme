import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { Check, ChevronsUpDown } from 'lucide-react';
import { cn, getInitials } from '@/lib/utils';

export interface BreadcrumbSelectorOption {
  id: string;
  label: string;
  sublabel?: string;
  monogram?: string;
  avatarUrl?: string | null;
}

export interface BreadcrumbSelectorAction {
  id: string;
  label: string;
  icon: ReactNode;
  onSelect: () => void;
}

interface TopbarBreadcrumbSelectorProps {
  /** Header text above options, e.g. "Clients" -> renders "Clients (4)" */
  heading: string;
  /** Accessible label for the trigger button */
  ariaLabel: string;
  /** Currently active option */
  activeOption: BreadcrumbSelectorOption;
  /** List of selectable options */
  options: BreadcrumbSelectorOption[];
  /** Callback when user chooses an option */
  onSelect: (optionId: string) => void;
  /** Whether to show a dark circular monogram badge (like Image 2 "Client" selector) */
  showMonogram?: boolean;
  /** Optional footer actions separated by a hairline divider (e.g. Invite client, Manage clients) */
  actions?: BreadcrumbSelectorAction[];
  /** Optional className for outer wrapper */
  className?: string;
}

function MonogramBadge({
  label,
  monogram,
  avatarUrl,
  size = 'sm',
}: {
  label: string;
  monogram?: string;
  avatarUrl?: string | null;
  size?: 'xs' | 'sm';
}) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  useEffect(() => {
    setFailedUrl(null);
  }, [avatarUrl]);

  const dims = size === 'xs' ? 'size-5 text-[9px]' : 'size-6 text-[10px]';
  if (avatarUrl && failedUrl !== avatarUrl) {
    return (
      <img
        src={avatarUrl}
        alt={label}
        onError={() => setFailedUrl(avatarUrl)}
        className={cn('shrink-0 rounded-full object-cover ring-1 ring-border', dims)}
      />
    );
  }
  return (
    <span
      aria-hidden="true"
      className={cn(
        'inline-flex shrink-0 items-center justify-center rounded-full bg-inverse font-semibold tracking-tight text-foreground-inverse',
        dims
      )}
    >
      {monogram ?? getInitials(label)}
    </span>
  );
}

export function TopbarBreadcrumbSelector({
  heading,
  ariaLabel,
  activeOption,
  options,
  onSelect,
  showMonogram = false,
  actions = [],
  className,
}: TopbarBreadcrumbSelectorProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const menuId = useId();

  useEffect(() => {
    if (!open) return;

    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  return (
    <div ref={containerRef} className={cn('relative inline-flex items-center', className)}>
      <button
        type="button"
        aria-label={ariaLabel}
        aria-expanded={open}
        aria-haspopup="listbox"
        aria-controls={open ? menuId : undefined}
        onClick={() => setOpen((prev) => !prev)}
        className={cn(
          'inline-flex max-w-[210px] items-center gap-x-2 rounded-lg px-2 py-1.5 text-sm font-medium text-foreground transition-colors cursor-pointer focus:outline-hidden focus-visible:ring-2 focus-visible:ring-primary/40 mobile:min-h-11 mobile:max-w-[180px] mobile:rounded-xl mobile:px-2.5',
          open ? 'bg-sidebar-nav-active' : 'hover:bg-sidebar-nav-active/70'
        )}
      >
        {showMonogram && (
          <MonogramBadge
            label={activeOption.label}
            monogram={activeOption.monogram}
            avatarUrl={activeOption.avatarUrl}
            size="sm"
          />
        )}
        <span className="truncate">{activeOption.label}</span>
        <ChevronsUpDown className="size-3.5 shrink-0 text-muted-foreground-1" />
      </button>

      {open && (
        <div
          id={menuId}
          role="listbox"
          aria-label={`${heading} selector`}
          className="absolute start-0 top-full z-50 mt-1.5 w-64 origin-top-left rounded-xl border border-dropdown-line bg-dropdown py-1.5 shadow-lg"
        >
          <div className="px-3.5 py-2 text-xs font-medium text-muted-foreground-1">
            {heading} ({options.length})
          </div>

          <div className="max-h-64 overflow-y-auto hs-scrollbar">
            {options.map((opt) => {
              const isSelected = opt.id === activeOption.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  onClick={() => {
                    onSelect(opt.id);
                    setOpen(false);
                  }}
                  className={cn(
                    'flex w-full items-center justify-between gap-x-2.5 px-3.5 py-2 text-left text-sm transition-colors cursor-pointer mobile:min-h-11 mobile:py-2.5',
                    isSelected
                      ? 'font-medium text-foreground bg-dropdown-item-hover/70'
                      : 'text-dropdown-item-foreground hover:bg-dropdown-item-hover'
                  )}
                >
                  <span className="flex min-w-0 items-center gap-x-2.5">
                    <span className="inline-flex size-4 shrink-0 items-center justify-center text-foreground">
                      {isSelected && <Check className="size-3.5 stroke-[2.25]" />}
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate">{opt.label}</span>
                      {opt.sublabel && (
                        <span className="block truncate text-[11px] font-normal text-muted-foreground-1">
                          {opt.sublabel}
                        </span>
                      )}
                    </span>
                  </span>
                  {showMonogram && (
                    <MonogramBadge
                      label={opt.label}
                      monogram={opt.monogram}
                      avatarUrl={opt.avatarUrl}
                      size="sm"
                    />
                  )}
                </button>
              );
            })}
          </div>

          {actions.length > 0 && (
            <>
              <div className="my-1.5 border-t border-dropdown-divider" />
              <div className="space-y-0.5">
                {actions.map((action) => (
                  <button
                    key={action.id}
                    type="button"
                    onClick={() => {
                      setOpen(false);
                      action.onSelect();
                    }}
                    className="flex w-full items-center gap-x-2.5 px-3.5 py-2 text-left text-sm text-dropdown-item-foreground transition-colors hover:bg-dropdown-item-hover cursor-pointer mobile:min-h-11 mobile:py-2.5"
                  >
                    <span className="inline-flex size-4 shrink-0 items-center justify-center text-muted-foreground-2">
                      {action.icon}
                    </span>
                    <span className="truncate">{action.label}</span>
                  </button>
                ))}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
