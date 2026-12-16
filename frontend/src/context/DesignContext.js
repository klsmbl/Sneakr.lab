/**
 * Sneakr.lab - DATASTALGO
 * Design state: sneaker model, layer colors, design, logo
 */

import { createContext, useContext, useState, useCallback, useEffect, useMemo } from 'react';
import { FREE_COLORS, FREE_MODEL, getPreset, getSneakerModel } from '../data/sneakerOptions';
import { materialsForModel } from '../data/shoeMaterials';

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
  layerMaterials: {},
  designId: 'plain',
  designName: 'Plain',
  logoUrl: null,
  logoPrompt: '',
};

const DesignContext = createContext(null);

function restoreDesign(saved, storedModelId) {
  const model = getSneakerModel(saved?.modelId || storedModelId) || FREE_MODEL;
  const preset = getPreset(saved?.designId, saved?.designName);
  return {
    ...DEFAULT_DESIGN,
    ...saved,
    modelId: model.id,
    modelName: model.name,
    designId: preset.id,
    designName: preset.name,
    layerMaterials: materialsForModel(model.id, saved?.layerMaterials),
    layerColors: {
      ...DEFAULT_LAYER_COLORS,
      accent: saved?.accentColor || DEFAULT_LAYER_COLORS.accent,
      ...saved?.layerColors,
    },
  };
}

function allowedColor(color, unlimited) {
  return typeof color === 'string' && /^#[0-9a-f]{6}$/i.test(color)
    && (unlimited || FREE_COLORS.includes(color.toUpperCase()));
}

function applyPalette(candidate, unlimited) {
  const entries = Object.entries(candidate.layerColors);
  const allowed = color => allowedColor(color, unlimited);
  if (allowed(candidate.accentColor) && entries.every(([, color]) => allowed(color))) return candidate;
  const fallback = color => allowed(color) ? color : '#FFFFFF';
  return {
    ...candidate,
    accentColor: fallback(candidate.accentColor),
    layerColors: Object.fromEntries(entries.map(([part, color]) => [part, fallback(color)])),
  };
}

export function DesignProvider({ children, ownerId, allModels = false, unlimitedColors = false, premiumMaterials = false, manageSaved = false, advancedPresets = false }) {
  const [session, setOpened] = useState(null);
  const opened = session?.ownerId === ownerId ? session : null;
  useEffect(() => {
    setOpened(current => current?.ownerId === ownerId ? current : null);
  }, [ownerId]);
  const closeDesign = useCallback(() => setOpened(null), []);
  const markSaved = useCallback((id, snapshot) => {
    setOpened(current => current?.id === id && current.design === snapshot
      ? { ...current, dirty: false } : current);
  }, []);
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
  const accessibleDesign = useCallback((candidate) => {
    if (!allModels && candidate.modelId !== FREE_MODEL.id) return DEFAULT_DESIGN;
    let design = applyPalette(candidate, unlimitedColors);
    if (!advancedPresets && getPreset(design.designId).premiumOnly) {
      design = { ...design, designId: DEFAULT_DESIGN.designId, designName: DEFAULT_DESIGN.designName };
    }
    return !premiumMaterials && Object.keys(design.layerMaterials).length
      ? { ...design, layerMaterials: {} }
      : design;
  }, [allModels, unlimitedColors, premiumMaterials, advancedPresets]);
  const currentDraft = useMemo(() => accessibleDesign(draft), [accessibleDesign, draft]);
  const design = opened?.design ?? currentDraft;
  const setDesignState = useCallback((update) => {
    if (opened) {
      if (manageSaved) {
        setOpened(current => current?.id === opened.id
          ? { ...current, design: update(current.design), dirty: true } : current);
      }
      return;
    }
    setDraft(current => update(accessibleDesign(current)));
  }, [accessibleDesign, opened, manageSaved]);

  useEffect(() => {
    if (draft !== design) return;
    localStorage.setItem(DESIGN_STORAGE_KEY, JSON.stringify(design));
    localStorage.setItem('sneakr_selected_model', design.modelId);
    localStorage.setItem('sneakr_selected_model_name', design.modelName);
  }, [design, draft]);

  const setModel = useCallback((modelId) => {
    const model = getSneakerModel(modelId);
    if (!model || (model.premiumOnly && !allModels)) return;
    setDesignState(d => ({
      ...d, modelId: model.id, modelName: model.name,
      layerMaterials: materialsForModel(model.id, d.layerMaterials),
    }));
  }, [allModels, setDesignState]);

  const setAccentColor = useCallback((accentColor) => {
    if (!allowedColor(accentColor, unlimitedColors)) return;
    setDesignState((d) => ({ ...d, accentColor }));
  }, [setDesignState, unlimitedColors]);

  const setLayerColor = useCallback((part, color) => {
    if (!allowedColor(color, unlimitedColors)) return;
    setDesignState((d) => ({
      ...d,
      layerColors: { ...d.layerColors, [part]: color },
    }));
  }, [setDesignState, unlimitedColors]);

  const setLayerMaterial = useCallback((part, finish) => {
    if (!premiumMaterials) return;
    setDesignState(d => ({
      ...d,
      layerMaterials: materialsForModel(d.modelId, { ...d.layerMaterials, [part]: finish }),
    }));
  }, [premiumMaterials, setDesignState]);

  const setDesign = useCallback((designId) => {
    const preset = getPreset(designId);
    if (preset.id !== designId || (preset.premiumOnly && !advancedPresets)) return;
    setDesignState(d => ({ ...d, designId, designName: preset.name }));
  }, [setDesignState, advancedPresets]);

  const setLogo = useCallback((logoUrl, logoPrompt) => {
    setDesignState((d) => ({ ...d, logoUrl, logoPrompt }));
  }, [setDesignState]);

  const resetDesign = useCallback(() => {
    setOpened(null);
    setDraft(DEFAULT_DESIGN);
    localStorage.removeItem(DESIGN_STORAGE_KEY);
  }, []);

  const loadDesign = useCallback((saved, id) => {
    const model = getSneakerModel(saved?.modelId);
    if (!model) throw new Error('This sneaker model is unavailable.');
    setOpened({ id, ownerId, design: restoreDesign(saved) });
  }, [ownerId]);

  const startModel = useCallback((modelId) => {
    const model = getSneakerModel(modelId);
    if (!model || (model.premiumOnly && !allModels)) return;
    setOpened(null);
    setDraft({ ...currentDraft, modelId: model.id, modelName: model.name,
      layerMaterials: materialsForModel(model.id, currentDraft.layerMaterials) });
  }, [allModels, currentDraft]);

  const value = {
    design,
    openedId: opened?.id,
    unsavedChanges: Boolean(opened?.dirty),
    markSaved,
    readOnly: Boolean(opened && !manageSaved),
    presetAdjusted: !opened && draft.designId !== design.designId && draft.modelId === design.modelId,
    closeDesign,
    startModel,
    colorsAdjusted: !opened && draft.layerColors !== design.layerColors && draft.modelId === design.modelId,
    materialsAdjusted: !opened && draft.layerMaterials !== design.layerMaterials && draft.modelId === design.modelId,
    setLayerMaterial,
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
