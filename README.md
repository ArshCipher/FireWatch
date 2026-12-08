# FireWatch - Firefighter Physiological Monitoring System

Real-time physiological telemetry and alerting platform for firefighter safety, built around NFPA 1582 medical thresholds. Tracks heart rate, core body temperature, motion/fall events, ambient conditions, and SCBA/equipment status over WebSockets.

## Overview

FireWatch uses a MERN stack (`MongoDB`, `Express`, `React + TypeScript`, `Node.js`) with Redis caching and Socket.IO streaming across separate frontend views and a backend API:

- **Onboarding Dashboard (Port 3001):** Firefighter registration, baseline vitals, and medical profiles.
- **Command Center Dashboard (Port 3002):** Live telemetry monitoring, active alerts, and acknowledgment/escalation workflow.
- **Data Simulation Dashboard (Port 3003):** 13 emergency scenarios for generating realistic sensor streams and testing alert routing.
- **Backend API (Port 3004):** REST API, WebSocket event bus, JWT auth, and threshold evaluation engine.

## System Architecture

```
┌─────────────────────────────────────────────────────────────────┐
│                    Frontend Applications                        │
│  React + TypeScript                                             │
│  - Onboarding Dashboard (Port 3001)                             │
│  - Command Center Dashboard (Port 3002)                         │
│  - Data Simulation Dashboard (Port 3003)                        │
└───────────────────────────────┬─────────────────────────────────┘
                                │
                                ▼
┌─────────────────────────────────────────────────────────────────┐
│                      Backend API Layer                          │
│  Node.js + Express (Port 3004)                                  │
│  - REST endpoints, Socket.IO, JWT auth, input validation        │
└───────────────────────────────┬─────────────────────────────────┘
                                │
                                ▼
┌─────────────────────────────────────────────────────────────────┐
│                     Data & Services Layer                       │
│  - MongoDB (profiles, sensor logs, alerts)                      │
│  - Redis (caching & real-time state)                            │
│  - AlertController, SimulationController, SocketService         │
└─────────────────────────────────────────────────────────────────┘
```

## Project Structure

```
FireWatch/
├── firefighter-mern-stack/
│   ├── backend/
│   │   ├── controllers/        # alertController, simulationController, firefighterController, sensorDataController
│   │   ├── models/             # Alert, Firefighter, SensorData, User
│   │   ├── routes/
│   │   ├── services/
│   │   ├── middleware/
│   │   ├── config/
│   │   ├── server.js
│   │   └── package.json
│   ├── frontend/
│   │   ├── src/
│   │   │   ├── components/
│   │   │   ├── pages/          # OnboardingDashboard, CommandCenterDashboard, DataSimulationDashboard, DiagnosticDashboard
│   │   │   ├── hooks/
│   │   │   ├── services/
│   │   │   ├── stores/         # Zustand state
│   │   │   ├── types/
│   │   │   └── App.tsx
│   │   ├── package.json
│   │   └── vite.config.ts
│   ├── docker-compose.yml
│   └── start-system-FIXED.bat
├── NFPA_1582_THRESHOLD_VERIFICATION.md
├── REDIS_CACHE_IMPLEMENTATION.md
└── README.md
```

## Tech Stack

- **Frontend:** React 18, TypeScript, Vite, Tailwind CSS, Framer Motion, Socket.IO Client, React Query, Zustand, React Router
- **Backend:** Node.js 18+, Express, MongoDB (Mongoose), Redis, Socket.IO, JWT, Helmet, express-rate-limit
- **Tooling:** Docker / Docker Compose, Nginx, PM2, Winston, Jest, Vitest

## Prerequisites

- Node.js 18+ and npm 9+
- MongoDB 7+ (local or Atlas)
- Redis 7+ (local or cloud)

## Quick Start

### 1. Clone the Repository
```bash
git clone https://github.com/ArshCipher/FireWatch.git
cd FireWatch
```

### 2. Backend Setup
```bash
cd firefighter-mern-stack/backend
npm install
cp .env.example .env
# Configure MONGODB_URI, REDIS_URL, and JWT_SECRET in .env
npm start
```

### 3. Frontend Setup
```bash
cd firefighter-mern-stack/frontend
npm install
npm run dev
```

### 4. Windows All-in-One Script
```cmd
cd firefighter-mern-stack
start-system-FIXED.bat
```

### 5. Docker Compose
```bash
cd firefighter-mern-stack
docker-compose up -d
```

## Configuration

### Backend (`backend/.env`)
```env
NODE_ENV=development
PORT=3004
MONGODB_URI=mongodb://localhost:27017/firefighter_monitoring
REDIS_URL=redis://localhost:6379
JWT_SECRET=change-this-in-production
JWT_EXPIRE=7d
FRONTEND_URL=http://localhost:3000
```

### Frontend (`frontend/.env`)
```env
VITE_API_URL=http://localhost:3004
VITE_WS_URL=http://localhost:3004
VITE_APP_TITLE=FireWatch - Firefighter Monitoring System
VITE_DEV_MODE=true
VITE_SHOW_DEBUG=true
VITE_ENABLE_NOTIFICATIONS=true
VITE_ENABLE_REALTIME=true
```

## API Reference

### Firefighters
```http
GET    /api/firefighters
POST   /api/firefighters
GET    /api/firefighters/:id
PUT    /api/firefighters/:id
DELETE /api/firefighters/:id
POST   /api/firefighters/:id/activate
POST   /api/firefighters/:id/deactivate
```

### Sensor Data
```http
POST   /api/sensor-data
GET    /api/sensor-data/:firefighterId
GET    /api/sensor-data/:firefighterId/latest
GET    /api/sensor-data/:firefighterId/timeline
DELETE /api/sensor-data/:firefighterId
```

### Alerts
```http
GET    /api/alerts
GET    /api/alerts/active
GET    /api/alerts/:id
POST   /api/alerts/:id/acknowledge
POST   /api/alerts/:id/resolve
DELETE /api/alerts/:id
```

### Simulation
```http
GET    /api/simulation/scenarios
POST   /api/simulation/start
POST   /api/simulation/stop/:firefighterId
GET    /api/simulation/active
GET    /api/simulation/status/:firefighterId
```

### Health
```http
GET    /api/health
GET    /api/health/detailed
GET    /api/metrics
```

### WebSocket Events
- `sensorDataUpdate` - Incoming physiological/environmental reading
- `alertGenerated` - New threshold alert triggered
- `alertUpdated` - Alert acknowledged or resolved
- `firefighterStatusUpdate` - Duty status change
- `systemStatus` - Backend health update

## Alert Thresholds (NFPA 1582)

### Heart Rate
- **CRITICAL:** >= 200 bpm or > 95% age-predicted max
- **HIGH:** 185-199 bpm
- **MODERATE:** 150-184 bpm
- **LOW:** 130-149 bpm

### Core Body Temperature
- **CRITICAL:** >= 39.0 C (102.2 F) - heat exhaustion / heat stroke risk
- **HIGH:** 38.5-38.9 C (101.3-102.0 F)
- **MODERATE:** 38.0-38.4 C (100.4-101.1 F)
- **LOW:** < 36.5 C (97.7 F) - hypothermia risk

### Environmental Air Quality
- **CRITICAL:** <= 25%
- **HIGH:** 26-50%
- **MODERATE:** 51-75%

### Movement & Equipment
- `FALL_DETECTED`: > 20g total acceleration
- `INACTIVITY_DETECTED`: < 0.8g sustained acceleration
- `SCBA_MALFUNCTION`, `EQUIPMENT_FAILURE`, `HELMET_OFF`, `COMMUNICATION_LOST`

## Simulation Scenarios

Each of the 13 built-in scenarios specifies target alert types so simulations only fire alerts relevant to that incident:

1. **Routine Training** - `TEMPERATURE_HIGH`, `HEART_RATE_MODERATE`
2. **Structure Fire** - `TEMPERATURE_HIGH`, `ENVIRONMENTAL_HAZARD`
3. **Wildfire Suppression** - `TEMPERATURE_CRITICAL`
4. **Heat Exhaustion** - `TEMPERATURE_CRITICAL`, `HEART_RATE_HIGH`
5. **Medical Emergency** - `HEART_RATE_CRITICAL` (>= 200 bpm)
6. **Fall Incident** - `FALL_DETECTED`, `INACTIVITY_DETECTED`
7. **Inactivity Scenario** - `INACTIVITY_DETECTED`
8. **Immobility Crisis** - `INACTIVITY_DETECTED`, `HEART_RATE_LOW`
9. **Search & Rescue** - `TEMPERATURE_MODERATE`, `HEART_RATE_MODERATE`
10. **HAZMAT Response** - `ENVIRONMENTAL_HAZARD`, `SCBA_MALFUNCTION`
11. **Equipment Failure** - `SCBA_MALFUNCTION`, `EQUIPMENT_MALFUNCTION`, `HELMET_REMOVAL`
12. **Communication Lost** - `COMMUNICATION_LOST`, `RADIO_FAILURE`
13. **Multi-Hazard Extreme** - All critical alert types

## Testing

```bash
# Backend
cd firefighter-mern-stack/backend
npm test
npm run test:coverage

# Frontend
cd firefighter-mern-stack/frontend
npm run test
npm run type-check
npm run lint
```

## Additional Notes

- [NFPA 1582 Threshold Verification](NFPA_1582_THRESHOLD_VERIFICATION.md)
- [Redis Cache Implementation](REDIS_CACHE_IMPLEMENTATION.md)

## License

MIT License. See [LICENSE](LICENSE) for details.
