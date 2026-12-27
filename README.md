# Spotter Weather-Aware Truck Routing

A full-stack **React + TypeScript + MapLibre GL JS + Django** web application that helps truck drivers and dispatchers choose the safest route based on **corridor weather forecasts, load weight, and travel time**.

---

## Key Features

- **3 Distinct Route Options:** Uses OSRM driving directions (`alternatives=3`) with automatic perpendicular-corridor via-point generation when a corridor yields fewer than 3 natural alternatives.
- **ETA-Synchronized Weather Sampling (10 / 25 / 50 mi):** Places checkpoints every **10**, **25**, or **50** miles along each route, interpolates each checkpoint's exact arrival time from OSRM step-level durations, and linearly interpolates Open-Meteo hourly forecasts (`wind_speed_10m`, `wind_gusts_10m`, `rain`, `snowfall`, `temperature_2m`, `weather_code`) to the truck's ETA.
- **Exact Risk & Load-Weight Rules Engine:** Classifies every checkpoint (`Low`, `Moderate`, `High`, `Severe`, `No Travel`) with load-weight overrides and explains the exact triggered rule drivers.
- **Deterministic Route Recommendation:** Ranks all 3 routes by safety first, then travel time, using Voronoi midpoint segment mileage so every route mile is accounted for accurately.
- **60fps Interactive Map & 0–48h Corridor Heatmap:** Built on **MapLibre GL JS** WebGL layers:
  - Color-coded route risk segments + clickable checkpoint markers with ETA/weather/rule popups
  - Native WebGL `heatmap` layer across the trip corridor with a **0–48 hour forecast slider**, Play/Pause animation, and `Risk / Wind / Rain / Snow` layer switching
  - Live truck ETA marker tracking along the selected route as you scrub `+0h` to `+48h`
- **Live & Storm Stress Test Modes:** Defaults to 100% live OSRM + Open-Meteo forecasts; includes an optional `Storm Test` mode to simulate a moving winter storm front for verifying Severe/No-Travel/Load rules on calm days.

---

## Risk & Recommendation Rules

### Checkpoint Thresholds
| Condition | Low | Moderate | High | Severe | No Travel |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Wind** | `<25 mph` | `25–34 mph` | `35–44 mph` | `45–54 mph` | `≥55 mph` |
| **Rain** | `<0.10 in/hr` | `0.10–0.25` | `0.25–0.50` | `0.50–1.00` | `>1.00` |
| **Snow** | `<0.5 in/hr` | `0.5–1.0` | `1.0–2.0` | `2.0–3.0` | `>3.0` |

### Load-Weight Overrides
- `≥55 mph` → **No Travel** for any load
- `45–54 mph` + `>30,000 lb` → **No Travel**
- `35–44 mph` + `>40,000 lb` → **Severe**

### Route Ranking Priority
1. Avoid **No Travel** miles (safety gate)
2. Fewest **Severe** miles
3. Fewest **High** miles
4. Lowest distance-weighted **average risk**
5. Shortest **travel time**

---

## Architecture & Project Layout

```
spotter_assessment/
├── backend/
│   ├── config/                # Django settings, URLs, WSGI
│   ├── routing/
│   │   ├── services/
│   │   │   ├── geocoding.py   # Photon + Nominatim fallback + LRU cache
│   │   │   ├── routing.py     # OSRM 3-route generator, checkpoint & ETA interpolation
│   │   │   ├── weather.py     # Batched parallel Open-Meteo client & 0–48h corridor grid
│   │   │   ├── risk.py        # Thresholds, load rules, Voronoi summary, ranking
│   │   │   └── planner.py     # Orchestration with spatial weather deduplication
│   │   ├── tests/             # Unit & API test suite (test_risk, test_routing, test_api)
│   │   ├── serializers.py
│   │   ├── views.py
│   │   └── urls.py
│   ├── Procfile
│   └── requirements.txt
└── frontend/
    ├── src/
    │   ├── api/client.ts
    │   ├── components/        # TripForm, RouteMap, ForecastSlider, RouteCards, CheckpointTable, RiskRulesModal
    │   ├── types/routing.ts
    │   ├── utils/risk.ts
    │   └── App.tsx
    └── package.json
```

---

## Local Development Setup

### 1. Backend (Django)
```bash
cd backend
python -m venv .venv
# Windows: .venv\Scripts\activate
# macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
python manage.py test routing
python manage.py runserver 8000
```

### 2. Frontend (React + Vite)
```bash
cd frontend
npm install
npm run dev
```
Open `http://localhost:5173`. Vite proxies `/api/*` requests directly to `http://127.0.0.1:8000`.

---

## API Endpoints

- `GET /api/health/` — Service health check.
- `GET /api/geocode/?q=Chicago` — Place autocomplete suggestions (`[{ label, lat, lon }]`).
- `POST /api/plan-route/` — Generates 3 ranked routes, ETA checkpoints, and 0–48h corridor heatmap.
  ```json
  {
    "origin": "Chicago, IL",
    "destination": "Denver, CO",
    "departure_time": "2026-12-17T15:00:00Z",
    "load_weight_lbs": 36000,
    "sample_interval_miles": 25,
    "weather_mode": "live"
  }
  ```

---

## Hosting / Deployment

- **Backend (Render / Railway / Fly.io):**
  - Build command: `pip install -r requirements.txt`
  - Start command: `gunicorn config.wsgi:application --bind 0.0.0.0:$PORT --workers 2 --threads 4 --timeout 60`
  - Environment variables: `DJANGO_DEBUG=False`, `DJANGO_SECRET_KEY=<secret>`, `DJANGO_ALLOWED_HOSTS=<your-backend-host>`, `CORS_ALLOWED_ORIGINS=<https://your-frontend-url>`
- **Frontend (Vercel / Netlify):**
  - Root directory: `frontend`
  - Build command: `npm run build`
  - Output directory: `dist`
  - Environment variable: `VITE_API_BASE_URL=<https://your-backend-url>`
