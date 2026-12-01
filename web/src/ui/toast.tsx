import { useEffect, useState } from 'react';
import { Toast, ToastContainer } from 'react-bootstrap';

/** Minimal global toast store (replacement for the notifications library). */
interface ToastItem { id: number; variant: 'success' | 'danger'; message: string }

let items: ToastItem[] = [];
let nextId = 1;
const listeners = new Set<(t: ToastItem[]) => void>();
const emit = () => listeners.forEach((l) => l(items));

export function showToast(variant: ToastItem['variant'], message: string) {
  const id = nextId++;
  items = [...items, { id, variant, message }];
  emit();
  setTimeout(() => dismiss(id), variant === 'danger' ? 8000 : 4000);
}

function dismiss(id: number) {
  items = items.filter((t) => t.id !== id);
  emit();
}

export function ToastHost() {
  const [list, setList] = useState(items);
  useEffect(() => {
    listeners.add(setList);
    return () => void listeners.delete(setList);
  }, []);
  return (
    <ToastContainer position="top-end" className="p-3 position-fixed">
      {list.map((t) => (
        <Toast key={t.id} bg={t.variant} onClose={() => dismiss(t.id)}>
          <Toast.Body className="d-flex text-white">
            <div className="me-auto">{t.message}</div>
            <button type="button" className="btn-close btn-close-white ms-2" aria-label="Close" onClick={() => dismiss(t.id)} />
          </Toast.Body>
        </Toast>
      ))}
    </ToastContainer>
  );
}
