/**
 * Sneakr.lab - DATASTALGO
 * Step 1: Sneaker model and design selection
 */

import { Link } from 'react-router-dom';
import { useDesign } from '../context/DesignContext';
import { useSubscription } from '../context/SubscriptionContext';
import { DESIGNS, getSneakerModel, SNEAKER_MODELS } from '../data/sneakerOptions';

export function SneakerSetup() {
  const { design, setModel, setDesign, presetAdjusted } = useDesign();
  const { tier, canAccessAllModels } = useSubscription();

  const models = SNEAKER_MODELS.filter((m) => !m.premiumOnly || canAccessAllModels());
  const selectedModel = getSneakerModel(design.modelId);

  return (
    <section className="card shadow-sm mb-4 customizer-panel-card">
      <div className="card-body">
        <h2 className="h6 mb-2">Model</h2>
        {canAccessAllModels() ? (
          <p className="text-muted small mb-3">Choose your base silhouette.</p>
        ) : (
          <p className="small mb-3">{selectedModel.name} is included free. <Link to="/subscription">Unlock all models</Link></p>
        )}

        {models.length > 1 && <div className="mb-3">
          <label className="form-label small text-muted mb-2">Shoe Model</label>
          <select
            className="form-select"
            value={selectedModel?.id ?? design.modelId}
            onChange={(e) => setModel(e.target.value)}
          >
            {models.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>
        </div>}
        <h2 className="h6 mt-3">Design presets</h2>
        <p className="small text-muted mb-2">Choose a pattern for the upper panels.</p>
        <div className="preset-grid" role="group" aria-label="Design presets">
          {DESIGNS.map(preset => {
            const locked = preset.premiumOnly && tier !== 'premium';
            return (
              <button type="button" key={preset.id} disabled={locked}
                aria-pressed={design.designId === preset.id}
                onClick={() => setDesign(preset.id)}>
                <span className={`preset-sample preset-sample--${preset.id}`} aria-hidden="true" />
                {preset.name}
                {locked && <small>Premium</small>}
              </button>
            );
          })}
        </div>
        {presetAdjusted && <p role="status" className="small mt-2">This draft uses Plain while your plan is free.</p>}
        {tier !== 'premium' && <Link className="small d-inline-block mt-2" to="/subscription">Unlock advanced presets</Link>}
      </div>
    </section>
  );
}
