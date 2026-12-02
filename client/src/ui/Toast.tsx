export interface ToastMessageView { id: string; message: string; tone: string }

/** The parent live region announces messages; this button keeps dismissal accessible. */
export function Toast({ toast, onDismiss }: { toast: ToastMessageView; onDismiss: (id: string) => void }) {
  return <button type="button" class={`kc-toast kc-toast--${toast.tone}`}
    title="Dismiss notification" onClick={() => onDismiss(toast.id)}>
    <span class="kc-toast__dot" aria-hidden="true" />
    <span>{toast.message}</span>
    <span class="wc2-toast__close" aria-hidden="true">×</span>
  </button>;
}
