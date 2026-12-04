import { useCart } from '../../state/CartContext.jsx';

export default function Toast() {
  const { toast, dismissToast, openDrawer, undoRemove } = useCart();
  return (
    <div className="toast-region" role="status" aria-live="polite">
      {toast && (
        <div className="toast" key={toast.id}>
          <svg className="toast-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.2 4.2L19 7" /></svg>
          <p>{toast.message}</p>
          {toast.action === 'view-cart' && <button type="button" onClick={() => { dismissToast(); openDrawer(); }}>View cart</button>}
          {toast.action === 'undo' && <button type="button" onClick={() => undoRemove(toast.undo)}>Undo</button>}
        </div>
      )}
    </div>
  );
}
