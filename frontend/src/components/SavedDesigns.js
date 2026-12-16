import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useDesign } from '../context/DesignContext';
import { useSubscription } from '../context/SubscriptionContext';
import { useUser } from '../context/UserContext';
import { describeMaterials } from '../data/shoeMaterials';
import { duplicateDesign, getDesign, getSavedDesigns } from '../services/api';

export function useSavedDesigns() {
  const { user } = useUser();
  const userId = user?.id;
  const [page, setPage] = useState(1);
  const [revision, setRevision] = useState(0);
  const [collection, setCollection] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!userId) return;
    let active = true;
    setError('');
    getSavedDesigns(page).then(data => {
      if (active) setCollection({ ...data, userId, page });
    }).catch(err => {
      if (active) setError(err.message || 'Unable to load designs.');
    });
    return () => { active = false; };
  }, [userId, page, revision]);

  function refresh(firstPage = false) {
    if (firstPage) setPage(1);
    setRevision(n => n + 1);
  }

  return { collection: collection?.userId === userId ? collection : null, page, setPage, refresh, error };
}

export function SavedDesigns({ library, account = false, disabled, onOpen }) {
  const { collection, page, setPage, refresh, error } = library;
  const { tier } = useSubscription();
  const { loadDesign, unsavedChanges } = useDesign();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const premium = tier === 'premium';

  async function select(id, copy = false) {
    setBusy(true);
    setNotice('');
    try {
      if (copy) {
        const created = await duplicateDesign(id);
        refresh(true);
        setNotice(`Created design #${created.id} from #${id}.`);
      } else {
        const item = await getDesign(id);
        loadDesign(item.design, id);
        if (account) navigate('/customizer');
        else {
          onOpen?.();
          setNotice('Design loaded.');
        }
      }
    } catch (err) {
      setNotice(err.message || 'Could not open this design.');
    } finally {
      setBusy(false);
    }
  }

  if (error) return <p role="alert">{error} <button type="button" onClick={() => refresh(true)}>Retry</button></p>;
  if (collection?.page !== page) return <p role="status">Loading saved designs…</p>;
  if (!collection.count) return <p>No saved designs yet.</p>;
  const button = account ? 'account-btn account-btn--ghost' : 'btn btn-sm btn-outline-primary';
  return (
    <div className="small mt-2">
      {!account && <h3 className="h6">Saved designs</h3>}
      {!premium && <p>View your designs here. <Link to="/subscription">Upgrade to edit and duplicate</Link></p>}
      {unsavedChanges && <p>Save or discard your edits before opening another design.{' '}
        {account && <Link to="/customizer">Return to the customizer</Link>}
      </p>}
      {notice && !unsavedChanges && <p role="status">{notice}</p>}
      <div className={account ? 'account-design-grid' : ''}>
        {collection.designs.map(({ id, design }) => (
          <article key={id} className={account ? 'account-card account-design-card' : 'border-top py-2'}>
            <strong>#{id} · {design.modelName} · {design.designName}</strong>
            <div>{describeMaterials(design.layerMaterials, design.modelId)}</div>
            <div className="d-flex gap-2 flex-wrap mt-2">
              <button type="button" className={button} disabled={disabled || busy || unsavedChanges} onClick={() => select(id)}>
                {premium ? 'Edit' : 'Load'}
              </button>
              {premium && <button type="button" className={button} disabled={disabled || busy}
                onClick={() => select(id, true)}>Duplicate</button>}
            </div>
          </article>
        ))}
      </div>
      {(page > 1 || collection.hasNext) && (
        <div className="d-flex gap-2 align-items-center mt-2">
          <button type="button" className={button} disabled={busy || page === 1} onClick={() => setPage(page - 1)}>Previous</button>
          <span>Page {page}</span>
          <button type="button" className={button} disabled={busy || !collection.hasNext} onClick={() => setPage(page + 1)}>Next</button>
        </div>
      )}
    </div>
  );
}
