# Sneakr.lab - Sneaker Customizer

**DATASTALGO Project** - A web-based sneaker customization platform with real-time 3D preview and subscription-based feature gating.

![Sneakr.lab](https://img.shields.io/badge/status-active-success.svg)
![React](https://img.shields.io/badge/React-19.2.4-blue.svg)
![Three.js](https://img.shields.io/badge/Three.js-0.182.0-black.svg)

## Features

### 🎨 Real-Time Customization
- **Multi-Zone Color Customization**: Upper, sole, and accent colors
- **Real-Time 3D Preview**: Interactive 3D model with rotation and zoom using Three.js
- **Classic Low Model**: Professional sneaker model with vertex coloring
- **Design Patterns**: Plain customization template

### 💎 Subscription Tiers
- **Free Tier**:
  - Classic Low sneaker model
  - 5 basic color options
  - Customizable upper, sole, and accents
  - Watermark on preview
  
- **Premium Tier**:
  - All free features
  - 15+ color options
  - Unlimited saved designs
  - HD export
  - No watermark
  - Access to premium models
  - PayPal-based upgrade flow (sandbox-ready)

### 💾 Data & API Integration
- Save and load designs from the Django API
- User authentication and subscription tracking
- Django API for AI virtual try-on endpoint


## Tech Stack

- **Frontend**: React 19, React Router DOM 7, Bootstrap 5
- **3D Rendering**: Three.js 0.182, React Three Fiber 9.5, React Three Drei 10.7
- **Backend**: Django and Django REST Framework (auth, designs, subscriptions, PayPal, and AI try-on)
- **State Management**: React Context API
- **Styling**: Bootstrap 5, Custom CSS

## Quick Start

Run these PowerShell commands from the repository root, the folder with both
`frontend` and `backend`. Use Node.js 20+ and Python 3.11+.

```powershell
npm.cmd --prefix frontend ci
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r backend/requirements.txt
.\.venv\Scripts\python.exe backend/manage.py migrate
```

Start Django in the first terminal.

```powershell
.\.venv\Scripts\python.exe backend/manage.py runserver 127.0.0.1:8000
```

Start React in a second terminal.

```powershell
npm.cmd start
```

Open [http://localhost:3000](http://localhost:3000). The API is at
[http://localhost:8000/api/](http://localhost:8000/api/). An unconfigured local
Django instance creates its own SQLite database in `backend/db.sqlite3`.

## Routes

- `/` - Landing page with hero section
- `/customizer` - 3D sneaker customizer interface

## Project Structure

```
Sneakr.lab/
├── frontend/             # React application
│   ├── public/
│   │   ├── index.html
│   │   ├── manifest.json
│   │   └── *.png        # Landing page images
│   ├── src/
│   │   ├── components/   # React components
│   │   │   ├── LandingPage.js
│   │   │   ├── LandingPage.css
│   │   │   ├── CustomizerPage.js
│   │   │   ├── SneakerSetup.js
│   │   │   ├── ColorCustomizer.js
│   │   │   ├── Mockup3D.js
│   │   │   ├── SaveExport.js
│   │   │   ├── OrderSummary.js
│   │   │   └── SubscriptionTierToggle.js
│   │   ├── context/      # React Context providers
│   │   │   ├── DesignContext.js
│   │   │   └── SubscriptionContext.js
│   │   ├── data/         # Static data and configurations
│   │   │   ├── sneakerOptions.js
│   │   │   └── sneakerModelAssets.js
│   │   ├── services/     # API client
│   │   │   └── api.js
│   │   ├── utils/        # Utility functions
│   │   │   └── designTextures.js
│   │   ├── App.js
│   │   ├── App.css
│   │   └── index.js
│   └── package.json
├── backend/              # Django REST API and migrations
├── .gitignore
└── package.json          # Root package file
```

## Adding 3D Models

The app supports custom 3D sneaker models in `.glb` or `.gltf` format:
- Download free models from [Sketchfab](https://sketchfab.com)
- Place them in `public/models/` directory
- Configure new models in `frontend/src/data/sneakerOptions.js`

The four catalog previews load their own GLBs from `frontend/public/models/`.
The Nike preview uses `nike-air-zoom-web.glb`, a copy with smaller textures. The
full-resolution Nike source is excluded from Vercel uploads.

To serve models from a CDN, upload the files listed for the catalog in
`frontend/src/data/sneakerModelAssets.js` under `/models/` and set
`REACT_APP_MODEL_ASSET_BASE_URL` to the CDN origin before building the app.

## Development

### Available Scripts

In the `frontend/` directory:
- `npm start` - Run development server (opens at http://localhost:3000)
- `npm run build` - Build for production
- `npm test` - Run tests
- `npm run eject` - Eject from Create React App

### Environment Variables

The app starts locally with its default settings. For optional services, copy
`frontend/.env.example` to `frontend/.env` and `backend/.env.example` to
`backend/.env`. Set the PayPal sandbox client ID and secret in the backend file.
Virtual try-on and the AI Logo Helper use Vertex AI credentials configured in
the backend file. Restart the affected service after editing its environment.

### AI Logo Helper

In the customizer, sign in and describe a logo. Pick one of three suggestions,
generate its transparent preview, then select **Apply to shoe**. Save the design
to keep the applied logo. Free accounts get three idea requests and three logo
renders per day, measured in UTC. Premium accounts have unlimited requests.

The backend uses Gemini 3.5 Flash-Lite for suggestions and Gemini Nano Banana 3
for transparent logo images. Configure `VERTEX_PROJECT_ID` with either
`GOOGLE_APPLICATION_CREDENTIALS` or `VERTEX_API_KEY` for a Google Cloud project
with access to both models. Apply Django migrations before launching the backend.

### Local PayPal demo

Set `PAYPAL_DEMO_MODE=True` in `backend/.env` and
`REACT_APP_PAYPAL_DEMO_MODE=true` in `frontend/.env`, then restart both services.
The demo runs with the local debug SQLite database and records simulated shoe
orders and Premium upgrades. Sign in with a local account and open `/checkout`
or `/subscription`.

For the hosted PayPal Sandbox approval page, set `PAYPAL_DEMO_MODE=False` and
add `PAYPAL_CLIENT_ID` and `PAYPAL_CLIENT_SECRET` from your sandbox app in
`backend/.env`. Set `REACT_APP_PAYPAL_DEMO_MODE=false` in `frontend/.env` and in
`frontend/.env.development.local` if that file exists. Restart both services
and select **Upgrade with PayPal**. Use a sandbox buyer account on PayPal's
approval page. [PayPal Sandbox guide](https://developer.paypal.com/sandbox-testing/overview)

### Membership billing

Run `python manage.py migrate` in `backend` before switching to the new plans page.
Migration 0005 calculates paid terms from completed purchases. Existing purchases
remain one-time payments. Accounts granted Premium without payment history have
no scheduled charge or expiry.

On `/subscription`, select Monthly or Yearly. Automatic renewal is optional.
Sandbox creates a product and plan when a recurring checkout is requested.
The buyer approves the subscription in PayPal. Demo mode simulates renewal locally.
Use **Cancel subscription** and **Confirm cancellation** to stop renewal and keep
access until the paid end date. A one-time purchase expires without cancellation.

The app checks PayPal on the billing page and when an expired recurring membership
requests its status. This is a Sandbox integration with on-demand synchronization.
Live recurring billing is disabled.

## Features in Detail

### Color Customization
Uses vertex coloring for real-time 3D model updates. The shoe starts with an all-white default and users can customize:
- **Upper**: Main body and sides
- **Sole**: Bottom section  
- **Accents**: Details and highlights

Colors are applied using Three.js vertex attributes based on Y-position of mesh vertices.

### Subscription System
- Free users see a watermark on the 3D preview
- Premium users get unlimited colors, no watermark, and HD export
- Tier status managed via React Context (`SubscriptionContext.js`)
- Upgrade checkout uses PayPal sandbox order create/capture endpoints

## Deployment

### Frontend

The root `vercel.json` builds the React app from `frontend/`. Set
`REACT_APP_DJANGO_API_URL` to the hosted Django API origin in Vercel before
building.

### Backend

On the Python host, install `backend/requirements.txt` and use `backend/` as the
working directory. Set `DEBUG=False`, `SECRET_KEY`, `DATABASE_URL`,
`ALLOWED_HOSTS`, and `FRONTEND_URL` using the hosted backend and frontend
settings. Apply migrations with `python manage.py migrate`, then start the service
with `gunicorn backend.wsgi:application`.

## Key Technologies

- **Three.js Vertex Coloring**: Real-time color application without texture maps
- **React Context API**: Global state management for design and subscription
- **React Three Fiber**: Declarative Three.js in React
- **Bootstrap 5**: Responsive UI components
- **PostgreSQL**: Optional design persistence

## Roadmap

- [ ] Add more sneaker models (Air Force 1, Jordan 1, etc.)
- [ ] Implement texture patterns (stripes, camo, gradient)
- [ ] Add material options (leather, suede, mesh)
- [ ] Social sharing features
- [ ] Design marketplace

## Contributing

This is a DATASTALGO project for sneaker customization. 

## License

This project is for educational and demonstration purposes.

---

**Sneakr.lab** - Where ideas become sneakers ✨

