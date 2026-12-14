import { useId, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { CircleAlert, X } from 'lucide-react';
import { cn } from '../../lib/cn';
import { Button, IconButton } from './Button';
import { useFocusTrap } from '../../hooks/useFocusTrap';

type DialogSize = 'sm' | 'md' | 'lg';

const sizeClasses: Record<DialogSize, string> = {
  sm: 'sm:max-w-md',
  md: 'sm:max-w-xl',
  lg: 'sm:max-w-3xl',
};

interface DialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  size?: DialogSize;
  children?: ReactNode;
  footer?: ReactNode;
  testId?: string;
  closeOnOverlay?: boolean;
  eyebrow?: string;
}

export function Dialog({
  open,
  onClose,
  title,
  description,
  size = 'md',
  children,
  footer,
  testId,
  closeOnOverlay = true,
  eyebrow,
}: DialogProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const descriptionId = useId();
  useFocusTrap(open, panelRef, onClose);

  if (!open) return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[100] flex items-end justify-center bg-ink/55 p-0 backdrop-blur-[2px] sm:items-center sm:p-6"
      onMouseDown={(event) => {
        if (closeOnOverlay && event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={description ? descriptionId : undefined}
        tabIndex={-1}
        className={cn(
          'reveal flex max-h-[92vh] w-full flex-col border border-line bg-paper shadow-float sm:max-h-[88vh]',
          sizeClasses[size],
        )}
        data-testid={testId}
      >
        <div className="flex items-start justify-between gap-4 border-b border-line px-5 py-4 sm:px-6">
          <div>
            {eyebrow ? <p className="label-caps text-brass-text">{eyebrow}</p> : null}
            <h2 id={titleId} className="text-[22px] text-ink">
              {title}
            </h2>
            {description ? (
              <p id={descriptionId} className="mt-1 max-w-prose text-[13px] leading-6 text-moss">
                {description}
              </p>
            ) : null}
          </div>
          <IconButton label="关闭对话框" onClick={onClose} className="-mr-1 -mt-1">
            <X className="h-4 w-4" aria-hidden="true" />
          </IconButton>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-5 sm:px-6">{children}</div>
        {footer ? (
          <div className="flex flex-wrap items-center justify-end gap-3 border-t border-line bg-sand/40 px-5 py-4 sm:px-6">
            {footer}
          </div>
        ) : null}
      </div>
    </div>,
    document.body,
  );
}

interface DrawerProps {
  open: boolean;
  onClose: () => void;
  title: string;
  eyebrow?: string;
  children?: ReactNode;
  footer?: ReactNode;
  testId?: string;
}

export function Drawer({ open, onClose, title, eyebrow, children, footer, testId }: DrawerProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  useFocusTrap(open, panelRef, onClose);

  if (!open) return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[100] flex justify-end bg-ink/55 backdrop-blur-[2px]"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className="drawer-in flex h-full w-full flex-col border-l border-line bg-paper shadow-float sm:w-[640px] sm:max-w-[92vw]"
        data-testid={testId}
      >
        <div className="flex items-start justify-between gap-4 border-b border-line px-5 py-4 sm:px-6">
          <div className="min-w-0">
            {eyebrow ? <p className="label-caps text-brass-text">{eyebrow}</p> : null}
            <h2 id={titleId} className="truncate text-[24px] text-ink">
              {title}
            </h2>
          </div>
          <IconButton label="关闭详情" onClick={onClose} className="-mr-1 -mt-1">
            <X className="h-4 w-4" aria-hidden="true" />
          </IconButton>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto">{children}</div>
        {footer ? (
          <div className="border-t border-line bg-sand/40 px-5 py-4 sm:px-6">{footer}</div>
        ) : null}
      </div>
    </div>,
    document.body,
  );
}

interface ConfirmDialogProps {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  description: ReactNode;
  confirmLabel: string;
  cancelLabel?: string;
  tone?: 'danger' | 'primary';
  loading?: boolean;
  error?: string;
  children?: ReactNode;
  testId?: string;
}

export function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title,
  description,
  confirmLabel,
  cancelLabel = '再想想',
  tone = 'danger',
  loading = false,
  error,
  children,
  testId,
}: ConfirmDialogProps) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={title}
      size="sm"
      testId={testId}
      closeOnOverlay={!loading}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={loading}>
            {cancelLabel}
          </Button>
          <Button
            variant={tone === 'danger' ? 'danger' : 'primary'}
            onClick={onConfirm}
            loading={loading}
            loadingText="处理中…"
          >
            {confirmLabel}
          </Button>
        </>
      }
    >
      <div className="text-[14px] leading-7 text-moss">{description}</div>
      {children ? <div className="mt-5">{children}</div> : null}
      {error ? (
        <p role="alert" className="mt-4 flex items-start gap-2 border border-danger/40 bg-danger/[0.05] px-3 py-2 text-[13px] text-danger">
          <CircleAlert aria-hidden="true" className="mt-1 h-3.5 w-3.5 shrink-0" />
          {error}
        </p>
      ) : null}
    </Dialog>
  );
}
