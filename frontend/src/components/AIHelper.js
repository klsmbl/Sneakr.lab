/** AI-assisted sneaker logo suggestions and preview. */

import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useDesign } from '../context/DesignContext';
import { useUser } from '../context/UserContext';
import { getLogoUsage, requestLogoHelper } from '../services/api';

export function AIHelper() {
  const { design, setLogo } = useDesign();
  const { user } = useUser();
  const userId = user?.id;
  const [draft, setDraft] = useState(null);
  const [suggestion, setSuggestion] = useState(null);
  const [selected, setSelected] = useState(null);
  const [preview, setPreview] = useState(null);
  const [remaining, setRemaining] = useState(null);
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState('');

  const prompt = (draft ?? design.logoPrompt ?? '').trim();
  const ideas = suggestion?.prompt === prompt ? suggestion.ideas : [];
  const chosenIdea = ideas[selected];

  useEffect(() => {
    if (!userId) return;
    let active = true;
    getLogoUsage().then((data) => {
      if (active) setRemaining(data.remaining);
    }).catch(() => {
      if (active) setRemaining(null);
    });
    return () => { active = false; };
  }, [userId]);

  async function run(action) {
    if (busy || !prompt || remaining?.[action] === 0) return;
    setError('');
    setBusy(action);
    try {
      const result = await requestLogoHelper(action, prompt, chosenIdea?.description);
      setRemaining(result.remaining);
      if (action === 'ideas') {
        setSuggestion({ prompt, ideas: result.ideas });
        setSelected(null);
        setPreview(null);
      } else {
        setPreview({ logoUrl: result.logoUrl, prompt });
      }
    } catch (err) {
      setError(err.message);
      if (err.remaining) setRemaining(err.remaining);
    } finally {
      setBusy(null);
    }
  }

  return (
    <section className="card customizer-panel-card customizer-logo-helper mb-4">
      <div className="card-body">
        <h2 className="h6 mb-2">AI Logo Helper</h2>
        {!user && (
          <p className="small mb-0">
            <Link to="/signin" state={{ returnTo: '/customizer' }}>Sign in</Link> to generate logo ideas.
          </p>
        )}
        {user && (
          <>
            <form onSubmit={(event) => { event.preventDefault(); run('ideas'); }}>
              <label className="form-label" htmlFor="logo-prompt">Describe your logo</label>
              <div className="d-flex flex-wrap gap-2">
                <input
                  id="logo-prompt"
                  className="form-control flex-fill"
                  type="text"
                  maxLength={240}
                  placeholder="Example: a mountain silhouette with my initials"
                  value={draft ?? design.logoPrompt ?? ''}
                  onChange={(event) => setDraft(event.target.value)}
                  disabled={Boolean(busy)}
                  required
                />
                <button type="submit" className="btn btn-primary" disabled={!prompt || Boolean(busy) || remaining?.ideas === 0}>
                  {busy === 'ideas' ? 'Generating ideas…' : 'Generate ideas'}
                </button>
              </div>
            </form>

            {remaining?.image != null && (
              <p className="small text-muted mt-2 mb-0">
                {remaining.ideas} idea requests and {remaining.image} logos left today.
              </p>
            )}

            {ideas.length > 0 && (
              <fieldset className="mt-3">
                <legend className="h6">Choose a logo idea</legend>
                {ideas.map((idea, index) => (
                  <label className="d-flex align-items-start gap-2 mb-2" key={index}>
                    <input
                      className="form-check-input"
                      type="radio"
                      name="logo-idea"
                      checked={selected === index}
                      onChange={() => { setSelected(index); setPreview(null); }}
                      disabled={Boolean(busy)}
                    />
                    <span><strong>{idea.name}</strong><br />{idea.description}</span>
                  </label>
                ))}
                <button
                  className="btn btn-primary"
                  type="button"
                  onClick={() => run('image')}
                  disabled={!chosenIdea || Boolean(busy) || remaining?.image === 0}
                >
                  {busy === 'image' ? 'Generating logo…' : 'Generate selected logo'}
                </button>
              </fieldset>
            )}
            {error && <p className="alert alert-warning mt-3 mb-0" role="alert">{error}</p>}

            {preview && preview.prompt === prompt && (
              <div className="d-flex align-items-center flex-wrap gap-3 mt-3">
                <img className="customizer-logo-image" src={preview.logoUrl} alt="Generated logo preview" />
                <button
                  className="btn btn-primary"
                  type="button"
                  onClick={() => { setLogo(preview.logoUrl, preview.prompt); setPreview(null); }}
                >
                  Apply to shoe
                </button>
              </div>
            )}
          </>
        )}

        {design.logoUrl && (
          <div className="d-flex align-items-center flex-wrap gap-3 mt-3">
            <img className="customizer-logo-image" src={design.logoUrl} alt="Logo applied to your shoe" />
            <button className="btn btn-outline-secondary" type="button" onClick={() => setLogo(null, design.logoPrompt)}>
              Remove logo
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
