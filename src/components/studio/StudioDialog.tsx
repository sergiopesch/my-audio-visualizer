import { useLayoutEffect, useRef, type ReactNode } from "react";
import { Icon } from "./Icons";

export function StudioDialog({
  title,
  children,
  onClose,
  drawer = false,
  focusLink = false,
}: {
  title: string;
  children: ReactNode;
  onClose: () => void;
  drawer?: boolean;
  focusLink?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  // Close while the modal is still connected so native focus restoration runs.
  useLayoutEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    if (focusLink) dialog?.querySelector<HTMLInputElement>('input[type="url"]')?.focus();
    return () => dialog?.close();
  }, [focusLink]);
  return (
    <dialog
      ref={ref}
      className={drawer ? "studio-dialog drawer" : "studio-dialog"}
      aria-labelledby="panel-title"
      onCancel={onClose}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div>
        <header>
          <h2 id="panel-title">{title}</h2>
          <button type="button" className="icon-button" aria-label="Close" onClick={onClose}>
            <Icon name="close" />
          </button>
        </header>
        {children}
      </div>
    </dialog>
  );
}
