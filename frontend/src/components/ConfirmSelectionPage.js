import { useNavigate, useSearchParams } from 'react-router-dom';
import { useDesign } from '../context/DesignContext';
import { StepIndicator } from './StepIndicator';
import { AnimatedBackground } from './AnimatedBackground';
import { Mockup3D } from './Mockup3D';
import { FREE_MODEL, getSneakerModel } from '../data/sneakerOptions';
import { useSubscription } from '../context/SubscriptionContext';
import './LandingPage.css';
import './ConfirmSelectionPage.css';

export function ConfirmSelectionPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { startModel } = useDesign();

  const { canAccessAllModels } = useSubscription();
  const model = getSneakerModel(searchParams.get('model')) || FREE_MODEL;
  const locked = model.premiumOnly && !canAccessAllModels();

  const handleProceed = () => {
    if (locked) return navigate('/subscription');
    startModel(model.id);
    navigate('/customizer');
  };

  return (
    <div className="home">
      <AnimatedBackground />

      <header className="header">
        <div className="header__content">
          <div className="header__brand" onClick={() => navigate('/')}>
            <img src="/Sneakr.lab.png" alt="SNEAKR.LAB" className="logo-img" />
          </div>
          <div className="header__icons">
            <button className="nav-link" onClick={() => navigate('/choose-shoe')}>
              ← Back
            </button>
          </div>
        </div>
      </header>

      <div className="confirm-page">
        <StepIndicator currentStep={2} />

        <div className="confirm-page__content">
          {/* Left: 3D model preview */}
          <div className="confirm-page__preview">
            <Mockup3D modelId={model.id} stockPreview={locked} />
          </div>

          {/* Right: info + actions */}
          <div className="confirm-page__info">
            <span className="confirm-page__cat">{model.category}</span>
            <h1 className="confirm-page__name">{model.name}</h1>
            <p className="confirm-page__desc">{model.description}</p>

            {locked && (
              <div className="confirm-page__premium-note">
                Upgrade to customize this model or choose {FREE_MODEL.name} for free.
              </div>
            )}

            <div className="confirm-page__actions">
              <button
                className="confirm-page__btn confirm-page__btn--back"
                onClick={() => navigate('/choose-shoe')}
              >
                ← Change Shoe
              </button>
              <button
                className="confirm-page__btn confirm-page__btn--proceed"
                onClick={handleProceed}
              >
                {locked ? 'Unlock Premium' : 'Proceed to Customize →'}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
