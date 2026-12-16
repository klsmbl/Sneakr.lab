import { SneakerSetup } from './SneakerSetup';
import { ColorCustomizer } from './ColorCustomizer';
import { AIHelper } from './AIHelper';
import { Mockup3D } from './Mockup3D';
import { SaveExport } from './SaveExport';
import { OrderSummary } from './OrderSummary';
import { CartPanel } from './CartPanel';
import { useNavigate } from 'react-router-dom';
import Footer from '../Footer';
import { useState, useCallback } from 'react';
import { useDesign } from '../context/DesignContext';
import { useCart } from '../context/CartContext';
import { SHOE_UNIT_PRICE } from '../data/checkoutPricing';
import 'bootstrap/dist/css/bootstrap.min.css';
import './CustomizerPage.css';

function CustomizerLayout() {
  const navigate = useNavigate();
  const { design, readOnly, openedId, closeDesign, unsavedChanges } = useDesign();
  const { itemCount, addItem } = useCart();
  const [size, setSize] = useState('US 9');
  const [quantity, setQuantity] = useState(1);
  const [captureFunction, setCaptureFunction] = useState(null);
  const [menuOpen, setMenuOpen] = useState(Boolean(openedId));

  const handleCaptureReady = useCallback((captureFunc) => {
    setCaptureFunction(() => captureFunc);
  }, []);

  const handleTryOnClick = () => {
    if (captureFunction) {
      const shoeImageData = captureFunction();
      if (shoeImageData) {
        localStorage.setItem('shoe_image', shoeImageData);
        navigate('/tryon');
      } else {
        alert('Failed to capture shoe image. Please try again.');
      }
    }
  };

  const getCartItem = () => ({
    modelId: design.modelId,
    modelName: design.modelName,
    designId: design.designId,
    designName: design.designName,
    layerColors: { ...design.layerColors },
    layerMaterials: { ...design.layerMaterials },
    logoPrompt: design.logoPrompt,
    size,
    quantity,
    previewImage: captureFunction?.() || localStorage.getItem('shoe_image'),
  });

  const proceedToCheckout = () => {
    if (!itemCount) addItem(getCartItem(), { open: false });
    navigate('/checkout');
  };

  return (
    <div className="customizer-shell">
      <header className="customizer-topbar">
        <div className="customizer-topbar__left">
          <button
            className="customizer-back-btn"
            onClick={() => navigate('/')}
            aria-label="Back to home"
          >
            ←
          </button>
          <div>
            <h1 className="customizer-product-name">{design.modelName || 'Custom Sneaker Model'}</h1>
            <p className="customizer-price">Starting at ${SHOE_UNIT_PRICE}</p>
          </div>
        </div>
      </header>

      <main className="customizer-main">
        <section className="customizer-center-stage">
          <Mockup3D onCaptureReady={handleCaptureReady} minimal />
        </section>

        <section className={`customizer-bottom-panel ${menuOpen ? 'is-expanded' : ''}`}>
          <div className="customizer-bottom-panel__core">
            {openedId && (
              <div className="d-flex flex-wrap align-items-center gap-2 mb-2" style={{ gridColumn: '1 / -1' }}>
                <strong>{readOnly ? 'Viewing' : 'Editing'} design #{openedId}</strong>
                {unsavedChanges && <span role="status">Unsaved changes</span>}
                <button type="button" className="customizer-zone-chip" onClick={closeDesign}>
                  {unsavedChanges ? 'Discard changes and return to draft' : 'Back to draft'}
                </button>
                {readOnly && <button type="button" className="customizer-zone-chip" onClick={() => navigate('/subscription')}>Unlock editing</button>}
              </div>
            )}
            {!readOnly && <>
              <SneakerSetup />
              <ColorCustomizer />
              <AIHelper />
            </>}
          </div>

          <div className="customizer-bottom-panel__extra" hidden={!menuOpen}>
            <div className="card shadow-sm mb-4 customizer-panel-card">
              <div className="card-body">
                <h5 className="h6 mb-3">Virtual Try-On</h5>
                <p className="text-muted small mb-3">See how your custom shoe looks on you.</p>
                <button
                  className="btn w-100 customizer-tryon-btn"
                  onClick={handleTryOnClick}
                  disabled={!captureFunction}
                >
                  Try On Your Shoe
                </button>
              </div>
            </div>

            <SaveExport captureFunction={captureFunction} />
            <OrderSummary
              captureFunction={captureFunction}
              getCartItem={getCartItem}
              size={size}
              setSize={setSize}
              quantity={quantity}
              setQuantity={setQuantity}
            />
          </div>

          <div className="customizer-bottom-panel__menu-row">
            <div className="customizer-menu-actions" hidden={!menuOpen}>
              <button
                type="button"
                className="customizer-menu-action-btn customizer-menu-action-btn--primary"
                onClick={proceedToCheckout}
              >
                Proceed to Checkout
              </button>
            </div>

            <button
              type="button"
              className="customizer-menu-btn"
              onClick={() => setMenuOpen((prev) => !prev)}
              aria-expanded={menuOpen}
            >
              {menuOpen ? 'Close Menu' : 'Menu'}
            </button>
          </div>
        </section>
      </main>

      <Footer />
      <CartPanel />
    </div>
  );
}

export function CustomizerPage() {
  return <CustomizerLayout />;
}
