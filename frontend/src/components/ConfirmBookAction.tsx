import { useId, useLayoutEffect, useRef, useState } from "react";
import type { Book } from "../types/book";

const actionCopy = {
  archive: { title: "Archive", detail: "will be hidden from the public catalog but kept in the library.", pending: "Archiving…", confirm: "Archive book" },
  restore: { title: "Restore", detail: "will return to the public catalog. Its loan availability will not change.", pending: "Restoring…", confirm: "Restore book" },
  delete: { title: "Delete", detail: "will be permanently removed from the library. This cannot be undone.", pending: "Deleting…", confirm: "Delete permanently" },
};

export type BookAction = keyof typeof actionCopy;

type Props = {
  book: Book;
  action: BookAction;
  onClose: () => void;
  onConfirm: () => Promise<string | undefined>;
};

export function ConfirmBookAction({ book, action, onClose, onConfirm }: Props) {
  const copy = actionCopy[action];
  const titleId = useId();
  const warningId = useId();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const submitting = useRef(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string>();

  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    dialog.showModal();
    cancelRef.current?.focus();
    return () => dialog.close();
  }, []);

  function cancel() {
    if (!submitting.current) onClose();
  }

  async function confirm() {
    if (submitting.current) return;
    submitting.current = true;
    setIsSubmitting(true);
    setError(undefined);

    try {
      const failure = await onConfirm();
      if (failure) setError(failure);
      else onClose();
    } catch {
      setError(`Could not ${action} the book.`);
    } finally {
      submitting.current = false;
      setIsSubmitting(false);
    }
  }

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      aria-describedby={warningId}
      className="surface fixed inset-0 m-auto w-11/12 max-w-lg p-6 backdrop:bg-ink/50"
      onCancel={(event) => {
        event.preventDefault();
        cancel();
      }}
    >
      <h2 id={titleId} className="font-display text-2xl">{copy.title} “{book.title}”?</h2>
      <p id={warningId} className="mt-3 text-ink/70">
        The book (ISBN {book.isbn}) {copy.detail}
      </p>
      {isSubmitting && <p className="mt-3" role="status">{copy.pending}</p>}
      {error && <p className="mt-3" role="alert">{error}</p>}
      <div className="mt-6 flex flex-wrap justify-end gap-3">
        <button ref={cancelRef} className="btn-secondary" disabled={isSubmitting} onClick={cancel} type="button">
          Cancel
        </button>
        <button className={action === "restore" ? "btn-primary" : "btn-quiet btn-danger"} disabled={isSubmitting} onClick={confirm} type="button">
          {copy.confirm}
        </button>
      </div>
    </dialog>
  );
}
