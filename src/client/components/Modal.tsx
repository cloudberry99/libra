import { useId, useLayoutEffect, useRef, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { IconButton } from './ui';

export function Modal({
  title,
  subtitle,
  children,
  close,
  wide = false,
}: {
  title: string;
  subtitle?: string;
  children: ReactNode;
  close: () => void;
  wide?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const lastFocused = useRef<HTMLElement | null>(null);
  const titleId = useId();
  useLayoutEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    window.dispatchEvent(new Event('libra:modal-open'));
    document.body.classList.add('modal-open');
    return () => {
      // Close before React removes the node so the browser restores focus to
      // its opener. Another dialog may still need the body's scroll lock.
      dialog?.close();
      if (!document.querySelector('dialog[open]')) document.body.classList.remove('modal-open');
    };
  }, []);
  return (
    <dialog
      ref={ref}
      className={`modal ${wide ? 'wide' : ''}`}
      aria-labelledby={titleId}
      onFocusCapture={(event) => {
        if (event.target instanceof HTMLElement && event.target.closest('dialog') === event.currentTarget)
          lastFocused.current = event.target;
      }}
      onCancel={(event) => {
        // If the browser cannot cancel this request, handle it after the native
        // close so a discard confirmation opens above the restored editor.
        if (!event.cancelable) return;
        event.preventDefault();
        close();
      }}
      onClose={(event) => {
        const dialog = event.currentTarget;
        if (event.target !== dialog || ref.current !== dialog || dialog.open) return;
        // Mounting owns visibility. Native closure must still go through the
        // caller's dirty/busy checks; unmount cleanup must never reopen it.
        const focused = lastFocused.current;
        dialog.showModal();
        // showModal() focuses the first control. Restore the editing position
        // before a confirmation captures the element it should return to.
        if (focused && dialog.contains(focused)) focused.focus({ preventScroll: true });
        close();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget && event.clientX !== 0) {
          const bounds = event.currentTarget.getBoundingClientRect();
          if (
            event.clientX < bounds.left ||
            event.clientX > bounds.right ||
            event.clientY < bounds.top ||
            event.clientY > bounds.bottom
          )
            close();
        }
      }}
    >
      <div className="modal-header">
        <div>
          <h2 id={titleId}>{title}</h2>
          {subtitle && <p>{subtitle}</p>}
        </div>
        <IconButton label="关闭" onClick={close}>
          <X size={20} />
        </IconButton>
      </div>
      {children}
    </dialog>
  );
}
