import { useEffect, useState } from 'react';
import { Button, Modal } from 'react-bootstrap';

/** Global confirmation dialog: confirmDialog({...}) opens a Bootstrap modal. */
export interface ConfirmOptions {
  title: string;
  body: string;
  confirmLabel: string;
  cancelLabel: string;
  variant?: string;
  onConfirm: () => void;
}

let current: ConfirmOptions | null = null;
const listeners = new Set<(c: ConfirmOptions | null) => void>();
const set = (c: ConfirmOptions | null) => {
  current = c;
  listeners.forEach((l) => l(c));
};

export const confirmDialog = (opts: ConfirmOptions) => set(opts);

export function ConfirmHost() {
  const [c, setC] = useState(current);
  useEffect(() => {
    listeners.add(setC);
    return () => void listeners.delete(setC);
  }, []);
  return (
    <Modal show={!!c} onHide={() => set(null)} centered>
      {c && (
        <>
          <Modal.Header closeButton>
            <Modal.Title as="h5">{c.title}</Modal.Title>
          </Modal.Header>
          <Modal.Body>{c.body}</Modal.Body>
          <Modal.Footer>
            <Button variant="secondary" onClick={() => set(null)}>{c.cancelLabel}</Button>
            <Button
              variant={c.variant ?? 'danger'}
              onClick={() => {
                c.onConfirm();
                set(null);
              }}
            >
              {c.confirmLabel}
            </Button>
          </Modal.Footer>
        </>
      )}
    </Modal>
  );
}
