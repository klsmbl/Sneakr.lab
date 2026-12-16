/**
 * Sneakr.lab - DATASTALGO
 * Nike-style color customization
 */

import { useState } from 'react';
import { Link } from 'react-router-dom';
import { FINISHES } from '../data/shoeMaterials';
import { useDesign } from '../context/DesignContext';
import { useSubscription } from '../context/SubscriptionContext';
import { FREE_COLORS, PREMIUM_COLORS, getSneakerModel } from '../data/sneakerOptions';

export function ColorCustomizer() {
  const { design, setLayerColor, colorsAdjusted, setLayerMaterial, materialsAdjusted } = useDesign();
  const { canUseUnlimitedColors, canUsePremiumMaterials } = useSubscription();
  const premiumMaterials = canUsePremiumMaterials();
  const [preferredZone, setSelectedZone] = useState('upper');

  // Get color zones for current model
  const currentModel = getSneakerModel(design.modelId);
  if (!currentModel) return null;
  const COLOR_ZONES = currentModel.colorZones;

  const unlimited = canUseUnlimitedColors();
  const colors = unlimited ? PREMIUM_COLORS : FREE_COLORS;
  const selectedZoneIndex = Math.max(0, COLOR_ZONES.findIndex((z) => z.id === preferredZone));
  const selectedZoneInfo = COLOR_ZONES[selectedZoneIndex];
  const selectedZone = selectedZoneInfo.id;
  const material = design.layerMaterials[selectedZone] || 'standard';
  const selectedZoneColor = (design.layerColors[selectedZone] || '#FFFFFF').toUpperCase();

  const moveZone = (direction) => {
    if (!COLOR_ZONES.length) return;
    const nextIndex = (selectedZoneIndex + direction + COLOR_ZONES.length) % COLOR_ZONES.length;
    setSelectedZone(COLOR_ZONES[nextIndex].id);
  };

  return (
    <section className="card shadow-sm mb-4 customizer-panel-card">
      <div className="card-body">
        <h2 className="h6 mb-2">Customization</h2>
        <p className="text-muted small mb-3">Fine-tune each part with precision.</p>

        <div className="customizer-step-nav">
          <button
            type="button"
            className="customizer-step-nav__arrow"
            onClick={() => moveZone(-1)}
            aria-label="Previous part"
          >
            ←
          </button>
          <div className="customizer-step-nav__label-wrap">
            <span className="customizer-step-nav__label">{selectedZoneInfo?.label || 'Base'}</span>
            <small className="customizer-step-nav__counter">{selectedZoneIndex + 1}/{COLOR_ZONES.length}</small>
          </div>
          <button
            type="button"
            className="customizer-step-nav__arrow"
            onClick={() => moveZone(1)}
            aria-label="Next part"
          >
            →
          </button>
        </div>

        <div className="customizer-zone-chips mb-3">
          {COLOR_ZONES.map((zone) => {
            const isSelected = selectedZone === zone.id;
            return (
              <button
                key={zone.id}
                type="button"
                className={`customizer-zone-chip ${isSelected ? 'is-active' : ''}`}
                onClick={() => setSelectedZone(zone.id)}
              >
                {zone.label}
              </button>
            );
          })}
        </div>

        <div className="border-top pt-3">
          <p className="text-muted small mb-3">{selectedZoneInfo?.description}</p>

          <div className="customizer-color-row">
            {colors.map((color) => {
              const isActive = selectedZoneColor === color;

              return (
                <button
                  key={color}
                  type="button"
                  className={`customizer-color-swatch ${isActive ? 'is-active' : ''}`}
                  style={{ backgroundColor: color }}
                  onClick={() => setLayerColor(selectedZone, color)}
                  title={color}
                  aria-label={`Color ${color}`}
                  aria-pressed={isActive}
                />
              );
            })}
          </div>

          {colorsAdjusted && (
            <p role="status" className="small mt-2 mb-0">
              Unavailable colors appear white in this copy. Your saved design keeps its original colors.
            </p>
          )}
          {unlimited ? (
            <label className="d-flex align-items-center gap-2 small mt-3">
              <input
                type="color"
                className="form-control form-control-color"
                value={selectedZoneColor}
                onChange={event => setLayerColor(selectedZone, event.target.value.toUpperCase())}
              />
              Custom color · {selectedZoneColor}
            </label>
          ) : (
            <p className="small mt-3 mb-0">
              {FREE_COLORS.length} free colors · <Link to="/subscription">Unlock custom colors with Premium</Link>
            </p>
          )}
        </div>
        <fieldset className="border-top mt-3 pt-3">
          <legend className="h6">Material for {selectedZoneInfo.label}</legend>
          <div className="finish-grid">
            {FINISHES.map(({ id, label }) => {
              const locked = id !== 'standard' && !premiumMaterials;
              return (
                <button key={id} type="button" disabled={locked}
                  aria-pressed={material === id}
                  onClick={() => setLayerMaterial(selectedZone, id)}>
                  <span aria-hidden="true" className={`finish-sample finish-sample--${id}`} />
                  {label}
                </button>
              );
            })}
          </div>
          {materialsAdjusted && (
            <p role="status" className="small mt-2 mb-0">This copy uses Standard. Your saved finishes are preserved.</p>
          )}
          {!premiumMaterials && (
            <Link className="small d-inline-block mt-2" to="/subscription">Unlock all materials with Premium</Link>
          )}
        </fieldset>
      </div>
    </section>
  );
}
