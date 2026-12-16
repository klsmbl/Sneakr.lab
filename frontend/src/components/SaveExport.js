/**
 * Sneakr.lab - DATASTALGO
 * Save design to PostgreSQL and export (HD for premium)
 */

import { useState, useEffect, useRef } from 'react';
import { useDesign } from '../context/DesignContext';
import { SavedDesigns, useSavedDesigns } from './SavedDesigns';
import { FREE_SAVED_DESIGNS_LIMIT, useSubscription } from '../context/SubscriptionContext';
import { saveDesign, updateDesign } from '../services/api';
import { useUser } from '../context/UserContext';
import { useNavigate } from 'react-router-dom';

export function SaveExport({ captureFunction }) {
  const { design, openedId, readOnly, loadDesign, resetDesign, markSaved, unsavedChanges } = useDesign();
  const { tier, canExportHD } = useSubscription();
  const { user } = useUser();
  const library = useSavedDesigns();
  const navigate = useNavigate();

  const [exported, setExported] = useState(false);
  const [message, setMessage] = useState(null);
  const [loading, setLoading] = useState(false);
  const [capture, setCapture] = useState(null);
  const capturedImage = capture?.id === openedId && !unsavedChanges ? capture?.image : null;
  const currentDesign = useRef(design);

  const savedDesignsCount = library.collection?.count;
  const canSave = tier === 'premium' || savedDesignsCount == null || savedDesignsCount < FREE_SAVED_DESIGNS_LIMIT;
  const canExport = canExportHD();

  useEffect(() => {
    currentDesign.current = design;
    if (unsavedChanges) setMessage(null);
    setExported(false);
    return () => { currentDesign.current = null; };
  }, [design, unsavedChanges]);

  async function handleSave() {
    if (!user) {
      setMessage('Please sign in to save your designs.');
      return;
    }
    if (readOnly) return;
    if (!canSave) {
      setMessage(`Free users can save up to ${FREE_SAVED_DESIGNS_LIMIT} designs. Upgrade for unlimited.`);
      return;
    }
    
    setMessage(null);
    setLoading(true);
    try {
      const image = captureFunction?.();
      if (openedId) {
        await updateDesign(openedId, design);
        markSaved(openedId, design);
        setCapture({ id: openedId, image });
        setMessage(`Saved changes to design #${openedId}.`);
      } else {
        const created = await saveDesign(design);
        if (currentDesign.current === design) {
          resetDesign();
          loadDesign(created.design, created.id);
          setCapture({ id: created.id, image });
        }
        setMessage(`Saved design #${created.id}.`);
      }
      library.refresh(!openedId);
    } catch (e) {
      setMessage(e instanceof Error ? e.message : 'Failed to save. Is the server running?');
    } finally {
      setLoading(false);
    }
  }

  function handleExport() {
    if (!user) {
      setMessage('Please sign in to export your designs.');
      return;
    }
    if (!canExport) {
      setMessage('HD export is available for premium users.');
      return;
    }
    
    // Capture the current shoe image for export
    if (captureFunction) {
      const shoeImageData = captureFunction();
      if (shoeImageData) {
        setCapture({ id: openedId, image: shoeImageData });
        downloadImage(shoeImageData, `sneakr-design-${design.modelName}-${Date.now()}.png`);
        setExported(true);
        setMessage('HD mockup exported and downloaded.');
      } else {
        setMessage('Failed to capture shoe image for export.');
      }
    } else {
      setExported(true);
      setMessage('HD mockup export started (concept only; no file in this demo).');
    }
  }

  function downloadImage(dataURL, filename) {
    const link = document.createElement('a');
    link.download = filename;
    link.href = dataURL;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  }

  return (
    <section className="card shadow-sm mb-4">
      <div className="card-body">
        <h2 className="h5 mb-3">4. Save & Export</h2>
        {!user && (
          <div className="alert alert-warning small mb-3">
            You are not signed in. <button className="btn btn-link btn-sm p-0" onClick={() => navigate('/signin')}>Sign in</button> to save and manage your designs.
          </div>
        )}
        <p className="text-muted small mb-3">
          {openedId ? (readOnly ? 'Viewing a saved design.' : `Changes will update design #${openedId}.`) : 'Save your current design.'}
        </p>

        <div className="d-flex flex-wrap gap-2 mb-2">
          <button
            type="button"
            className="btn btn-outline-primary"
            disabled={readOnly || (openedId && !unsavedChanges) || (!canSave && user) || loading}
            onClick={handleSave}
          >
            {loading ? 'Saving…' : openedId ? (readOnly ? 'Saved' : 'Save changes') : 'Save design'}
          </button>
          <button
            type="button"
            className="btn btn-outline-secondary"
            disabled={(!canExport && user) || exported}
            onClick={handleExport}
          >
            {exported ? 'Exported' : 'Export HD mockup'}
          </button>
          {capturedImage && (
            <button
              type="button"
              className="btn btn-outline-success"
              onClick={() => downloadImage(capturedImage, `sneakr-design-${design.modelName}-${Date.now()}.png`)}
            >
              📱 Download Image
            </button>
          )}
        </div>

        {capturedImage && (
          <div className="mt-3 mb-3">
            <label className="form-label small">Your Custom Shoe Design</label>
            <div className="border rounded p-2 bg-light">
              <img 
                src={capturedImage} 
                alt="Custom Shoe Design" 
                className="img-fluid rounded"
                style={{ maxHeight: '200px', width: 'auto' }}
              />
            </div>
          </div>
        )}

        {user && (
          <p className="text-muted small mb-2">
            {tier === 'free'
              ? `Saved designs: ${savedDesignsCount ?? '—'} / ${FREE_SAVED_DESIGNS_LIMIT} (free). Upgrade for unlimited and HD export.`
              : 'Unlimited saves and HD export.'}
          </p>
        )}

        {user && <SavedDesigns library={library} disabled={loading} onOpen={() => setMessage(null)} />}

        {message && (
          <div className="alert alert-info small mt-2 mb-0" role="status">
            {message}
          </div>
        )}
      </div>
    </section>
  );
}
