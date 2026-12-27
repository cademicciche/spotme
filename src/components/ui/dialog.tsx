import * as React from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { cn } from '@/lib/utils';

interface DialogContextValue {
  open: boolean;
  setOpen: (next: boolean) => void;
  titleId: string;
  descriptionId: string;
}

const DialogContext = React.createContext<DialogContextValue | null>(null);

function useDialogContext() {
  const ctx = React.useContext(DialogContext);
  if (!ctx) throw new Error('Dialog components must be rendered inside <Dialog>');
  return ctx;
}

export interface DialogProps {
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  children: React.ReactNode;
}

export function Dialog({ open: controlledOpen, defaultOpen = false, onOpenChange, children }: DialogProps) {
  const [uncontrolledOpen, setUncontrolledOpen] = React.useState(defaultOpen);
  const isControlled = controlledOpen !== undefined;
  const open = isControlled ? controlledOpen : uncontrolledOpen;
  const baseId = React.useId();

  const setOpen = React.useCallback(
    (next: boolean) => {
      if (!isControlled) setUncontrolledOpen(next);
      onOpenChange?.(next);
    },
    [isControlled, onOpenChange]
  );

  return (
    <DialogContext.Provider
      value={{
        open,
        setOpen,
        titleId: `${baseId}-title`,
        descriptionId: `${baseId}-desc`,
      }}
    >
      {children}
    </DialogContext.Provider>
  );
}

export function DialogTrigger({
  children,
  asChild = false,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { asChild?: boolean }) {
  const { setOpen } = useDialogContext();
  if (asChild && React.isValidElement<Record<string, unknown>>(children)) {
    const existingClick = children.props.onClick as ((e: React.MouseEvent) => void) | undefined;
    return React.cloneElement(children, {
      onClick: (e: React.MouseEvent) => {
        existingClick?.(e);
        setOpen(true);
      },
    });
  }
  return (
    <button
      type="button"
      {...props}
      onClick={(e) => {
        props.onClick?.(e);
        setOpen(true);
      }}
    >
      {children}
    </button>
  );
}

export function DialogClose({
  children,
  asChild = false,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { asChild?: boolean }) {
  const { setOpen } = useDialogContext();
  if (asChild && React.isValidElement<Record<string, unknown>>(children)) {
    const existingClick = children.props.onClick as ((e: React.MouseEvent) => void) | undefined;
    return React.cloneElement(children, {
      onClick: (e: React.MouseEvent) => {
        existingClick?.(e);
        setOpen(false);
      },
    });
  }
  return (
    <button
      type="button"
      {...props}
      onClick={(e) => {
        props.onClick?.(e);
        setOpen(false);
      }}
    >
      {children}
    </button>
  );
}

export function DialogContent({
  className,
  children,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  const { open, setOpen, titleId, descriptionId } = useDialogContext();

  React.useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, setOpen]);

  if (!open) return null;

  return createPortal(
    <div
      className="hs-overlay open fixed inset-0 z-80 flex items-center justify-center overflow-x-hidden overflow-y-auto bg-black/55 p-4 backdrop-blur-[2px] mobile:items-end mobile:p-0"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      aria-describedby={descriptionId}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) setOpen(false);
      }}
    >
      <div
        className={cn(
          'relative flex w-full max-w-lg max-h-[90dvh] flex-col overflow-y-auto rounded-xl border border-overlay-line bg-overlay p-5 text-foreground shadow-xl pointer-events-auto sm:p-6 hs-scrollbar',
          'mobile:max-w-none mobile:max-h-[92dvh] mobile:rounded-t-3xl mobile:rounded-b-none mobile:border-x-0 mobile:border-b-0 mobile:px-5 mobile:pt-3 mobile:pb-[max(1.5rem,env(safe-area-inset-bottom))]',
          className
        )}
        {...props}
      >
        {/* Mobile bottom-sheet drag handle */}
        <div
          aria-hidden="true"
          className="mx-auto mb-3 hidden h-1.5 w-11 shrink-0 rounded-full bg-border mobile:block"
        />
        <button
          type="button"
          onClick={() => setOpen(false)}
          aria-label="Close dialog"
          className="absolute end-4 top-4 inline-flex size-8 items-center justify-center rounded-full border border-transparent bg-surface text-surface-foreground hover:bg-surface-hover focus:outline-hidden focus:bg-surface-focus cursor-pointer mobile:end-3 mobile:top-3 mobile:size-11"
        >
          <span className="sr-only">Close</span>
          <X className="size-4 mobile:size-5" />
        </button>
        {children}
      </div>
    </div>,
    document.body
  );
}

export function DialogHeader({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        'mb-4 flex flex-col gap-y-1 border-b border-overlay-divider pb-3.5 pe-9',
        className
      )}
      {...props}
    />
  );
}

export function DialogTitle({ className, ...props }: React.HTMLAttributes<HTMLHeadingElement>) {
  const { titleId } = useDialogContext();
  return (
    <h3
      id={titleId}
      className={cn('text-lg font-bold leading-snug text-foreground', className)}
      {...props}
    />
  );
}

export function DialogDescription({
  className,
  ...props
}: React.HTMLAttributes<HTMLParagraphElement>) {
  const { descriptionId } = useDialogContext();
  return (
    <p id={descriptionId} className={cn('text-sm text-muted-foreground-1', className)} {...props} />
  );
}

export function DialogFooter({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        'mt-5 flex flex-col-reverse gap-2 border-t border-overlay-divider pt-4 sm:flex-row sm:justify-end mobile:flex-col-reverse mobile:gap-2.5 mobile:[&>button]:w-full',
        className
      )}
      {...props}
    />
  );
}
