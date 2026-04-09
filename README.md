# Skyreti Community

## Overview

This repository contains a starter full-stack web application for a community interaction and management platform. It is designed for use cases such as educational institutions, residential societies, organizations, and interest-based groups.

The platform now includes:

- a React and TypeScript frontend
- an Express and TypeScript backend API with persistent local JSON storage
- secure auth with JWT access/refresh tokens and password hashing
- real-time chat with Socket.IO
- image upload support for posts and avatars
- comments, reactions, saved posts, and notifications
- admin moderation, reports, scheduled announcements, and audit logs
- search/discovery, groups, events, and RSVP flows
- sub-communities/channels, polls and voting, lost-and-found + marketplace
- SOS incident alerts with acknowledgement tracking and donation campaigns
- event check-in with code-based attendance analytics
- reputation leaderboard and AI moderation assistant
- system diagnostics via "Check Everything" page
- Docker and CI setup

## Project Structure

```text
.
|-- apps
|   |-- api
|   `-- web
|-- docs
|   `-- requirements-specification.md
|-- package.json
`-- .gitignore
```

## Applications

### Web App

- Built with React, TypeScript, and Vite
- Routed app pages: `Feed`, `Chat`, `Discover`, `Groups/Events`, `Sub-Communities`, `Polls`, `Listings`, `SOS`, `Donations`, `Reputation`, `AI Moderation`, `Notifications`, `Profile`, `Check Everything`, `Admin`
- Real API integration for auth, posts, reactions, comments, save, reports, search, groups, events, and moderation
- Socket.IO client for real-time messaging

### API

- Built with Express and TypeScript
- Uses persistent local storage at `apps/api/data/db.json`
- Exposes full endpoints for:
  - auth (`signup`, `login`, `refresh`, `me`, `logout`)
  - profile and avatar upload
  - posts, comments, reactions, save
  - notifications
  - chat and connections
  - announcements (including scheduled publishing)
  - search and trending
  - groups, group membership, events, RSVP
  - admin reports, moderation actions, and audit logs

## Getting Started

### 1. Install dependencies

```bash
npm install
```

### 2. Setup environment

```bash
cp apps/api/.env.example apps/api/.env
cp apps/web/.env.example apps/web/.env
```

### 3. Start both apps in development mode

```bash
npm run dev
```

### Demo Accounts

- `admin@example.com / admin123`
- `asha@example.com / password123`

### 4. Start apps separately

```bash
npm run dev:api
npm run dev:web
```

## Default Development Ports

- Web: `http://localhost:5173`
- API: `http://localhost:4000`

## Docker

```bash
docker compose up --build
```

## Production Deployment

1. Deploy API service:
- Build command: `npm install && npm run build -w apps/api`
- Start command: `node apps/api/dist/index.js`
- Required env: `PORT`, `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `ACCESS_TOKEN_TTL`, `REFRESH_TOKEN_TTL_DAYS`, `UPLOAD_DIR`

2. Deploy Web service:
- Build command: `npm install && npm run build -w apps/web`
- Publish directory: `apps/web/dist`
- Set web env:
  - `VITE_API_URL=https://your-api-domain.com`
  - `VITE_SOCKET_URL=https://your-api-domain.com`

3. Deploy with Docker (production image):
- API image serves compiled backend on port `4000`
- Web image serves static build via nginx on port `80`

## CI and Testing

- GitHub Actions workflow: `.github/workflows/ci.yml`
- API test command:

```bash
npm run test -w apps/api
```

## Documentation

- [Requirements Specification](docs/requirements-specification.md)
