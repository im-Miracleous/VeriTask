# VeriTask — 100% Serverless Face-Auth Todo Dashboard

VeriTask is a privacy-first task dashboard powered by on-device facial recognition (`@vladmandic/face-api`), PBKDF2-hashed fallback PINs, and optional AES-256-GCM encrypted JSON backups. All biometric vectors and tasks stay 100% inside your browser—zero servers, zero cloud accounts.

## Project Directory Structure

```text
.
├── .github/
│   └── workflows/
│       └── deploy.yml                # Automated GitHub Pages build & deploy workflow
├── public/
│   └── models/                       # Lightweight @vladmandic/face-api model weights
│       ├── tiny_face_detector_model-weights_manifest.json
│       ├── tiny_face_detector_model.bin
│       ├── face_landmark_68_model-weights_manifest.json
│       ├── face_landmark_68_model.bin
│       ├── face_recognition_model-weights_manifest.json
│       └── face_recognition_model.bin
├── src/
│   ├── components/
│   │   ├── AuthView.tsx              # Privacy consent gate, Face Login, Face Enroll & 3-strike PIN fallback
│   │   ├── BackupRestoreModal.tsx    # AES-256-GCM encrypted & plain JSON export/import modal
│   │   ├── Dashboard.tsx             # Header, 4-col KPI strip, filter/search/sort & task list
│   │   ├── TaskModal.tsx             # Create / Edit task modal
│   │   └── WebcamScanner.tsx         # Live oval webcam guide & real-time face alignment HUD
│   ├── services/
│   │   ├── crypto.ts                 # Web Crypto PBKDF2 PIN hashing & AES-256-GCM backup encryption
│   │   ├── faceAuth.ts               # @vladmandic/face-api initialization, 128D extraction & Euclidean match
│   │   └── storage.ts                # localStorage persistence, user-scoped todos & validated backup I/O
│   ├── types.ts                      # Core TypeScript domain models & enums
│   ├── App.tsx                       # Root session state, theme manager & model preloader
│   ├── index.css                     # Tailwind CSS v4 + @custom-variant dark + Swiss typography
│   └── main.tsx                      # React entry point
├── index.html
├── package.json
└── vite.config.ts                    # Configured with base: './' for GitHub Pages subpaths
```

## Quick Start & Model Setup Commands

If scaffolding fresh or refreshing the local face recognition model weights:

```bash
# 1. Scaffold Vite + React + TypeScript project (if starting from scratch)
npm create vite@latest veritask -- --template react-ts
cd veritask

# 2. Install runtime & styling dependencies
npm install @vladmandic/face-api lucide-react tailwindcss @tailwindcss/vite

# 3. Create public/models directory and download lightweight model weights via curl
mkdir -p public/models
BASE_URL="https://cdn.jsdelivr.net/npm/@vladmandic/face-api/model"

curl -L "$BASE_URL/tiny_face_detector_model-weights_manifest.json" -o public/models/tiny_face_detector_model-weights_manifest.json
curl -L "$BASE_URL/tiny_face_detector_model.bin" -o public/models/tiny_face_detector_model.bin

curl -L "$BASE_URL/face_landmark_68_model-weights_manifest.json" -o public/models/face_landmark_68_model-weights_manifest.json
curl -L "$BASE_URL/face_landmark_68_model.bin" -o public/models/face_landmark_68_model.bin

curl -L "$BASE_URL/face_recognition_model-weights_manifest.json" -o public/models/face_recognition_model-weights_manifest.json
curl -L "$BASE_URL/face_recognition_model.bin" -o public/models/face_recognition_model.bin

# 4. Run development server or production build
npm run dev
npm run build
```

> **Automatic CDN Fallback**: VeriTask loads weights from `./models` first (using relative paths compatible with GitHub Pages subpaths) and automatically falls back to jsDelivr (`https://cdn.jsdelivr.net/npm/@vladmandic/face-api/model`) if local weights are missing.

## Enabling GitHub Pages Deployment

1. Push this repository to GitHub with `main` as your default branch.
2. In your GitHub repository, open **Settings → Pages**.
3. Under **Build and deployment → Source**, select **GitHub Actions**.
4. Push any commit to `main` (or trigger **Actions → Deploy VeriTask to GitHub Pages → Run workflow**).
5. GitHub Actions will automatically run `npm ci`, `npm run build`, and publish `dist/` to `https://<username>.github.io/<repo-name>/`.
