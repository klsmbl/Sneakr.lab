/**
 * Sneakr.lab - DATASTALGO
 * Design state: sneaker model, layer colors, design, logo
 */

import { createContext, useContext, useState, useCallback, useEffect } from 'react';
import { FREE_MODEL, getSneakerModel } from '../data/sneakerOptions';

const DESIGN_STORAGE_KEY = 'sneakr_current_design';

const DEFAULT_LAYER_COLORS = {
  upper: '#FFFFFF',
  sole: '#FFFFFF',
  midsole: '#FFFFFF',
  midsoleRim: '#FFFFFF',
  laces: '#FFFFFF',
  toe: '#FFFFFF',
  logo: '#FFFFFF',
  tongue: '#FFFFFF',
  swoosh: '#FFFFFF',
  accent: '#FFFFFF',
  stitching: '#FFFFFF',
  heel: '#FFFFFF',
  // Converse color zones
  LEATHER_MAIN: '#FFFFFF',
  EYELETS: '#FFFFFF',
  HEELCAP: '#FFFFFF',
  INSOLE: '#FFFFFF',
  LACES: '#FFFFFF',
  'MIDSOLE.001': '#FFFFFF',
  OUTERSOLE: '#FFFFFF',
  STITCHES: '#FFFFFF',
  TAGS: '#FFFFFF',
  TOETIP: '#FFFFFF',
  TONGUE: '#FFFFFF',
};

const DEFAULT_DESIGN = {
  modelId: FREE_MODEL.id,
  modelName: FREE_MODEL.name,
  accentColor: '#FFFFFF',
  layerColors: DEFAULT_LAYER_COLORS,
  designId: 'plain',
  designName: 'Plain',
  logoUrl: null,
  logoPrompt: '',
};

const DesignContext = createContext(null);

function restoreDesign(saved, storedModelId) {
  const model = getSneakerModel(saved?.modelId || storedModelId) || FREE_MODEL;
  return {
    ...DEFAULT_DESIGN,
    ...saved,
    modelId: model.id,
    modelName: model.name,
    layerColors: {
      ...DEFAULT_LAYER_COLORS,
      accent: saved?.accentColor || DEFAULT_LAYER_COLORS.accent,
      ...saved?.layerColors,
    },
  };
}

export function DesignProvider({ children, allModels = false }) {
  const [draft, setDraft] = useState(() => {
    const storedModelId = localStorage.getItem('sneakr_selected_model');

    let savedDesign = null;
    try {
      const raw = localStorage.getItem(DESIGN_STORAGE_KEY);
      savedDesign = raw ? JSON.parse(raw) : null;
    } catch {
      savedDesign = null;
    }

    return restoreDesign(savedDesign, storedModelId);
  });

  // Keep a Premium draft intact while the account is being restored.
  const accessibleDesign = useCallback((candidate) => (
    allModels || candidate.modelId === FREE_MODEL.id ? candidate : DEFAULT_DESIGN
  ), [allModels]);
  const design = accessibleDesign(draft);
  const setDesignState = useCallback((update) => {
    setDraft(current => update(accessibleDesign(current)));
  }, [accessibleDesign]);

  useEffect(() => {
    if (draft !== design) return;
    localStorage.setItem(DESIGN_STORAGE_KEY, JSON.stringify(design));
    localStorage.setItem('sneakr_selected_model', design.modelId);
    localStorage.setItem('sneakr_selected_model_name', design.modelName);
  }, [design, draft]);

  const setModel = useCallback((modelId) => {
    const model = getSneakerModel(modelId);
    if (!model || (model.premiumOnly && !allModels)) return;
    setDesignState(d => ({ ...d, modelId: model.id, modelName: model.name }));
  }, [allModels, setDesignState]);

  const setAccentColor = useCallback((accentColor) => {
    setDesignState((d) => ({ ...d, accentColor }));
  }, [setDesignState]);

  const setLayerColor = useCallback((part, color) => {
    setDesignState((d) => ({
      ...d,
      layerColors: { ...d.layerColors, [part]: color },
    }));
  }, [setDesignState]);

  const setDesign = useCallback((designId, designName) => {
    setDesignState((d) => ({ ...d, designId, designName }));
  }, [setDesignState]);

  const setLogo = useCallback((logoUrl, logoPrompt) => {
    setDesignState((d) => ({ ...d, logoUrl, logoPrompt }));
  }, [setDesignState]);

  const resetDesign = useCallback(() => {
    setDraft(DEFAULT_DESIGN);
    localStorage.removeItem(DESIGN_STORAGE_KEY);
  }, []);

  const loadDesign = useCallback((saved) => {
    const model = getSneakerModel(saved?.modelId);
    if (!model) throw new Error('This sneaker model is unavailable.');
    if (model.premiumOnly && !allModels) {
      throw new Error(`Upgrade to Premium to customize ${model.name}.`);
    }
    setDraft(restoreDesign(saved));
  }, [allModels]);

  const value = {
    design,
    setModel,
    setAccentColor,
    setLayerColor,
    setDesign,
    setLogo,
    resetDesign,
    loadDesign,
  };

  return (
    <DesignContext.Provider value={value}>
      {children}
    </DesignContext.Provider>
  );
}

export function useDesign() {
  const ctx = useContext(DesignContext);
  if (!ctx) throw new Error('useDesign must be used within DesignProvider');
  return ctx;
}
