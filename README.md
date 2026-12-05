# Spidy — Motion-Controlled 3D Spider-Man Game & Virtual Pet World

A full-stack, motion-controlled 3D Spider-Man-inspired open-world action game and living virtual pet experience upgraded from `paridhigupta-23/spidy`, preserving all 25 original secret messages and the original virtual pet features.

## Protected Feature: Original Secret Messages
- `api/unlock-message.js` is preserved verbatim with all 25 original messages.
- Secret code verification uses `process.env.SECRET_CODE` strictly on the server (never exposed in frontend code).
- Preserves the `POST /api/unlock-message` contract (`{ code }` -> `{ messages }`) and one-by-one sequential message reading experience.

## Core Features
1. **3D Open World (Three.js)**
   - Articulated multi-part 3D Spider-Man hero with procedural run, jump, web-swing, wall-climb, dash, and combat animations.
   - Playable Midtown city with 16 multi-part skyscrapers, rooftop beacons, avenues, streetlamps, central plaza, spinning Web Coins, and patrolling Rogue Security Drones.
   - Real pendulum web-swinging physics (attaches to building facades, transfers radial tension into tangential swing momentum, launches on release), wall climbing, and third-person chase camera.
2. **Local Webcam Hand Controls (MediaPipe)**
   - Runs 100% locally in the browser using `@mediapipe/tasks-vision` `HandLandmarker` (no webcam video leaves your device).
   - Neutral-position calibration, EMA movement smoothing, dead zones, cooldowns, confidence gating, live skeleton preview, and one-click camera disable.
   - Full keyboard + mouse controls and a quick Keyboard/Webcam toggle.
3. **Temporal 1D CNN Gesture Recognition Pipeline**
   - 7 gesture classes: `open_palm`, `closed_fist`, `punch`, `left_swipe`, `right_swipe`, `upward_move`, `downward_move`.
   - In-app **Gesture Lab** for collecting real labelled webcam landmark sequences (persisted in IndexedDB with individual sample deletion and validated JSON export/import), preprocessing (`24` frames × `69` normalized pose + velocity features with missing-frame interpolation), disjoint stratified train/val/test splitting, async Temporal 1D CNN training (`Conv1D → ReLU → MaxPool1D → Conv1D → ReLU → GlobalAvgPool → Dense → Softmax`), Precision/Recall/F1 and 7×7 Confusion Matrix evaluation, and validated JSON weights export/import.
   - Standalone CLI training script: `npm run train:cnn -- ml/dataset.json`.
   - Honestly defaults to the MediaPipe rule-based recognizer until real user samples are collected and trained.
4. **Living Virtual Pet Room & Shared Progression**
   - Preserves Feeding, Resting, Playing, Complimenting, Hunger, Energy, Happiness, Mood, Affection, Personality, Web Coins, Room Themes (`classic`, `neon`, `comfy`, `comic`), and Decorations (`poster`, `plant`, `headphones`, `neon`, `comfy`, `comic`).
   - Adds 3D patrol suits, web-fluid upgrades, Midtown Missions, Achievements, and unified player profiles.
5. **Full-Stack Express + MongoDB Atlas Backend**
   - Password hashing via Node `crypto.scrypt` + timing-safe comparison and signed Bearer tokens.
   - Server-validated shop purchases, pet actions, gameplay rewards, missions, and achievements.
   - Connects to MongoDB Atlas via `MONGODB_URI`, with automatic local JSON fallback (`data/spidy-store.json`) when running locally without credentials.

## Environment Variables
Copy `.env.example` to `.env` and configure:
- `SECRET_CODE` — Required by `api/unlock-message.js` to unlock the 25 secret messages.
- `MONGODB_URI` — MongoDB Atlas connection string (optional locally; falls back to local JSON store).
- `JWT_SECRET` — Secret key for signing auth tokens (auto-generates ephemeral secret if omitted).
- `CLIENT_ORIGIN` — Allowed frontend origin when deploying frontend and backend separately.
- `VITE_API_BASE_URL` — Backend base URL for Vercel frontend deployments pointing to Render.

## Local Development
```bash
npm install
npm run dev
```
Open `http://localhost:3000`.

## Deployment Architecture (Vercel + Render + MongoDB Atlas)
- **Vercel (Frontend + Secret Messages Serverless API)**: Uses `vercel.json` to serve the Vite production bundle while keeping `/api/unlock-message` routed directly to `api/unlock-message.js`. Set `SECRET_CODE` and `VITE_API_BASE_URL` (pointing to your Render backend) in Vercel Project Settings.
- **Render (Backend API)**: Uses `render.yaml` (`npm install && npm run build`, `npm start`). Set `MONGODB_URI`, `SECRET_CODE`, `JWT_SECRET`, and `CLIENT_ORIGIN` in Render Environment Variables.
- **MongoDB Atlas (Database)**: Create a cluster, whitelist Render outbound IPs, and supply the connection string as `MONGODB_URI`.
