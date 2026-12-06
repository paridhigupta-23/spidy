# 🕷️ SPIDY — Motion-Controlled 3D Open World

### Your hands. Your movements. Your city. Your game.

Spidy is a full-stack, motion-controlled 3D Spider-Man-inspired open-world experience built with **React, TypeScript, Three.js, MediaPipe, and a Temporal 1D CNN gesture-recognition pipeline**.

Instead of relying only on traditional keyboard controls, Spidy lets players interact with the game using real-time webcam hand tracking. Move your hand, perform gestures, swing through a procedural city, complete missions, collect rewards, and build your own virtual pet world.

This project combines 3D game development, computer vision, machine learning, physics simulation, and full-stack web development into one interactive experience.

---

## ✨ Highlights

- **3D Open World:** Explore a procedurally generated Midtown-inspired city.
- **Motion Controls:** Control Spidey through real-time webcam hand tracking.
- **Gesture Recognition:** MediaPipe landmark tracking with a trainable Temporal 1D CNN pipeline.
- **Web-Swinging Physics:** Experience swinging, wall climbing, jumping, dashing, and combat.
- **Virtual Pet World:** Feed, play with, and build a relationship with your virtual pet.
- **Player Progression:** Unlock suits, upgrades, achievements, missions, and room decorations.
- **Full-Stack Architecture:** Express backend, MongoDB Atlas integration, authentication, and persistent player progression.

---

## 🎮 Game Features

### 1. Open-World 3D Gameplay

Explore a custom-built city featuring:

- Procedurally generated multi-part skyscrapers.
- Rooftops, avenues, streetlights, and a central plaza.
- Collectible Web Coins.
- Patrolling Rogue Security Drones.
- Rooftop exploration and mission objectives.
- Third-person chase camera.

Spidey has an articulated 3D character rig with procedural animations for running, jumping, swinging, climbing, dashing, and combat.

### 2. Webcam-Based Motion Controls

Spidy uses **MediaPipe HandLandmarker** to track hand landmarks through the player's webcam.

The tracking pipeline includes:

- Real-time hand landmark detection.
- Neutral-position calibration.
- Exponential moving average smoothing.
- Movement dead zones and sensitivity adjustment.
- Confidence thresholds.
- Action cooldowns.
- Gesture-trigger latching to prevent repeated actions.

Webcam processing runs locally in the browser. Webcam video is not uploaded to a remote server by the hand-tracking pipeline.

### Gesture Controls

| Hand movement / gesture | Game action |
|---|---|
| Move hand left | Move Spidey left |
| Move hand right | Move Spidey right |
| Push hand forward | Move forward |
| Pull hand backward | Move backward |
| Punch gesture | Jump |
| Closed fist | Combat stance / strike |
| Left swipe | Web dash left |
| Right swipe | Web dash right |
| Upward movement | Shoot web / swing |
| Downward movement | Web slam |
| Open palm | Stop movement |

Keyboard and mouse controls are also available.

### 3. Temporal 1D CNN Gesture Recognition

Spidy includes an in-app Gesture Lab for building and training a custom gesture-recognition model using real webcam landmark sequences.

**Supported gesture classes:**

- `open_palm`
- `closed_fist`
- `punch`
- `left_swipe`
- `right_swipe`
- `upward_move`
- `downward_move`

**ML pipeline:**

1. Collect labelled gesture samples.
2. Store samples locally using IndexedDB.
3. Preprocess landmark sequences.
4. Normalize pose and velocity features.
5. Interpolate missing frames.
6. Create stratified train, validation, and test splits.
7. Train a Temporal 1D CNN.
8. Evaluate precision, recall, F1-score, and confusion matrix.
9. Export or import trained model weights.

**Model architecture:**

`Conv1D → ReLU → MaxPool1D → Conv1D → ReLU → Global Average Pooling → Dense → Softmax`

The model processes 24-frame sequences with 69 normalized pose and velocity features.

**Important:** The game uses a MediaPipe rule-based gesture recognizer as its fallback when trained CNN weights are not available. CNN-based inference is used when compatible trained weights are loaded.

---

## 🏙️ More Than a Game

### Virtual Pet World

Spidy also includes a living virtual pet experience with:

- Feeding and resting.
- Playing and complimenting.
- Hunger, energy, happiness, and mood.
- Affection and personality progression.
- Web Coins and room customization.
- Multiple room themes and decorations.

### Missions and Progression

- Midtown Missions.
- Achievement tracking.
- Collectible rewards.
- Unlockable Spider-Man suit palettes.
- Web-fluid upgrades.
- Inventory and shop.
- Unified player profiles.

### Secret Messages

The project preserves its original secret-message experience, including all 25 original messages.

- Server-side secret-code verification.
- Sequential message reading.
- Protected secret code through environment variables.
- Dedicated API endpoint.

---

## 🛠️ Tech Stack

| Technology | Purpose |
|---|---|
| React 19 | User interface |
| TypeScript | Application logic and type safety |
| Vite | Development and production builds |
| Three.js | 3D rendering and game engine |
| MediaPipe Tasks Vision | Real-time hand tracking |
| Temporal 1D CNN | Gesture classification |
| Express.js | Backend API |
| MongoDB Atlas | Persistent database |
| Mongoose | Database modeling |
| Node.js Crypto | Password hashing and security |
| IndexedDB | Local gesture dataset storage |
| Vercel | Frontend and serverless deployment |
| Render | Backend hosting |

---

## 🏗️ Architecture

```text
                 PLAYER
                   |
          Keyboard / Webcam
                   |
          MediaPipe Hand Tracking
                   |
          Landmark Preprocessing
                   |
          Gesture Recognition
             /          \
       Trained CNN    Rule-Based
             \          /
              Player Input
                   |
             Game Engine
                   |
          Three.js 3D World
                   |
        Physics / Animation / HUD
                   |
             Game Progress
                   |
              Express API
                   |
             MongoDB Atlas
```

The webcam gesture pipeline operates locally in the browser. Backend services handle account authentication and server-validated progression.

---

## 📁 Project Structure

```text
spidy/
│
├── api/
│   └── unlock-message.js
│
├── ml/
│   └── train_cnn.mjs
│
├── server/
│   ├── config/
│   │   └── db.ts
│   ├── middleware/
│   │   └── auth.ts
│   ├── models/
│   │   └── User.ts
│   ├── routes/
│   │   ├── auth.ts
│   │   └── game.ts
│   └── data/
│       └── catalog.ts
│
├── src/
│   ├── components/
│   ├── context/
│   ├── game/
│   ├── ml/
│   ├── pet/
│   ├── services/
│   ├── styles/
│   └── vision/
│
├── server.ts
├── render.yaml
├── vercel.json
├── vite.config.ts
├── package.json
└── tsconfig.json
```

---

## 🚀 Getting Started

### Prerequisites

- Node.js
- npm
- Git
- A webcam for motion controls
- A modern browser with WebGL support

### 1. Clone the repository

```bash
git clone https://github.com/paridhigupta-23/spidy.git
cd spidy
```

### 2. Install dependencies

```bash
npm install
```

### 3. Configure environment variables

Create a `.env` file using `.env.example` as a reference.

```env
SECRET_CODE=your_secret_code
MONGODB_URI=your_mongodb_connection_string
JWT_SECRET=your_long_random_secret
CLIENT_ORIGIN=http://localhost:3000
VITE_API_BASE_URL=
```

Never commit `.env` files, database credentials, authentication secrets, or private tokens.

### 4. Start the development server

```bash
npm run dev
```

Open:

`http://localhost:3000`

Allow webcam access when prompted to use motion controls.

### 5. Build for production

```bash
npm run build
```

### 6. Run TypeScript checks

```bash
npm run lint
```

---

## 🧠 Training the Gesture Model

The in-app Gesture Lab supports collecting and training custom gesture datasets.

A standalone training script is also available:

```bash
npm run train:cnn -- ml/dataset.json
```

The dataset should contain compatible labelled gesture sequences.

Trained weights can be exported and imported through the application's Gesture Lab.

---

## ☁️ Deployment

Spidy is designed around a multi-service deployment architecture.

| Service | Responsibility |
|---|---|
| Vercel | Frontend and secret-message serverless API |
| Render | Express backend |
| MongoDB Atlas | Persistent player data |

### Vercel configuration

Configure the required environment variables in the Vercel project settings.

- `SECRET_CODE`
- `VITE_API_BASE_URL`

### Render configuration

Configure:

- `MONGODB_URI`
- `JWT_SECRET`
- `CLIENT_ORIGIN`
- `SECRET_CODE`

Refer to `render.yaml` for the backend deployment configuration.

### MongoDB Atlas

Create a MongoDB Atlas cluster and configure its connection string through `MONGODB_URI`.

---

## 🔐 Security and Privacy

- Webcam hand tracking is processed locally in the browser.
- Secret-code validation happens on the server.
- Passwords are hashed using Node.js `crypto.scrypt`.
- Authentication uses signed Bearer tokens.
- Shop purchases and progression rewards are validated by the backend.
- Sensitive configuration is supplied through environment variables.

---

## 🎯 Project Goals

Spidy explores how computer vision and machine learning can make interactive gaming more immersive and accessible.

The project brings together:

- Real-time computer vision.
- Gesture-based human-computer interaction.
- Temporal sequence classification.
- 3D graphics and physics simulation.
- Full-stack application development.
- Persistent game progression.

The long-term vision is to create a richer motion-controlled open-world experience where physical gestures become natural gameplay interactions.

---

## 👩‍💻 Developer

**Paridhi Gupta**

B.Tech — Electronics and Communication Engineering

Interested in software engineering, machine learning, computer vision, and interactive applications.

- GitHub: [@paridhigupta-23](https://github.com/paridhigupta-23)
- Project Repository: [Spidy](https://github.com/paridhigupta-23/spidy)

---

## ⭐ Support

If you find Spidy interesting, consider giving the repository a star!

**Built with curiosity, code, computer vision, and a little Spider-Man energy. 🕷️**
