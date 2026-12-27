import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ArrowRight, Search, X } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface CommandSearchItem {
  id: string;
  label: string;
  description?: string;
  group: string;
  icon?: ReactNode;
  onSelect: () => void;
}

interface CommandSearchDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  items: CommandSearchItem[];
  placeholder?: string;
}

export function CommandSearchDialog({
  open,
  onOpenChange,
  items,
  placeholder = 'Search pages, clients, or actions...',
}: CommandSearchDialogProps) {
  const [query, setQuery] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const handleGlobalKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        onOpenChange(!open);
      } else if (e.key === 'Escape' && open) {
        onOpenChange(false);
      }
    };
    window.addEventListener('keydown', handleGlobalKey);
    return () => window.removeEventListener('keydown', handleGlobalKey);
  }, [open, onOpenChange]);

  useEffect(() => {
    if (open) {
      setQuery('');
      const id = window.setTimeout(() => inputRef.current?.focus(), 20);
      return () => window.clearTimeout(id);
    }
  }, [open]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (item) =>
        item.label.toLowerCase().includes(q) ||
        item.group.toLowerCase().includes(q) ||
        (item.description?.toLowerCase().includes(q) ?? false)
    );
  }, [items, query]);

  const grouped = useMemo(() => {
    const map = new Map<string, CommandSearchItem[]>();
    for (const item of filtered) {
      const list = map.get(item.group) ?? [];
      list.push(item);
      map.set(item.group, list);
    }
    return Array.from(map.entries());
  }, [filtered]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-80 flex items-start justify-center px-4 pt-[12vh] mobile:px-3 mobile:pt-[max(1rem,env(safe-area-inset-top))]"
      role="dialog"
      aria-modal="true"
      aria-label="Quick search"
    >
      <div
        className="fixed inset-0 bg-black/45 backdrop-blur-[2px]"
        onClick={() => onOpenChange(false)}
        aria-hidden="true"
      />
      <div className="relative z-10 w-full max-w-lg overflow-hidden rounded-2xl border border-overlay-line bg-overlay shadow-2xl">
        <div className="flex items-center gap-x-2.5 border-b border-overlay-divider px-4 py-3 mobile:py-2.5">
          <Search className="size-4 shrink-0 text-muted-foreground-1 mobile:size-5" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={placeholder}
            className="w-full border-0 bg-transparent p-0 text-sm text-foreground placeholder:text-muted-foreground-1 focus:ring-0 focus:outline-hidden mobile:text-base"
          />
          <button
            type="button"
            onClick={() => onOpenChange(false)}
            aria-label="Close search"
            className="inline-flex size-6 items-center justify-center rounded-md text-muted-foreground-1 hover:bg-surface hover:text-foreground cursor-pointer mobile:size-11 mobile:rounded-xl"
          >
            <X className="size-4 mobile:size-5" />
          </button>
        </div>

        <div className="max-h-80 overflow-y-auto p-2 hs-scrollbar">
          {grouped.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground-1">
              No matching results for &ldquo;{query}&rdquo;.
            </p>
          ) : (
            grouped.map(([group, groupItems]) => (
              <div key={group} className="mb-2 last:mb-0">
                <p className="px-2.5 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground-1">
                  {group}
                </p>
                <div className="space-y-0.5">
                  {groupItems.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        onOpenChange(false);
                        item.onSelect();
                      }}
                      className={cn(
                        'flex w-full items-center justify-between gap-x-3 rounded-lg px-2.5 py-2 text-left text-sm transition-colors hover:bg-dropdown-item-hover cursor-pointer mobile:min-h-12 mobile:rounded-xl mobile:px-3 mobile:py-2.5'
                      )}
                    >
                      <span className="flex min-w-0 items-center gap-x-2.5">
                        {item.icon && (
                          <span className="inline-flex size-7 shrink-0 items-center justify-center rounded-md bg-surface text-muted-foreground-2">
                            {item.icon}
                          </span>
                        )}
                        <span className="min-w-0">
                          <span className="block truncate font-medium text-foreground">
                            {item.label}
                          </span>
                          {item.description && (
                            <span className="block truncate text-xs text-muted-foreground-1">
                              {item.description}
                            </span>
                          )}
                        </span>
                      </span>
                      <ArrowRight className="size-3.5 shrink-0 text-muted-foreground-1" />
                    </button>
                  ))}
                </div>
              </div>
            ))
          )}
        </div>

        <div className="flex items-center justify-between border-t border-overlay-divider bg-background-1/60 px-4 py-2 text-[11px] text-muted-foreground-1">
          <span>Navigate quickly across SpotMe</span>
          <span>ESC to close</span>
        </div>
      </div>
    </div>
  );
}
