# 28 Days Challenge

A web application for creating and tracking 28-day challenges. This tool helps users commit to new habits or activities by breaking them down into a manageable 28-day period.

## Features

- **User Authentication**: Register, login, and logout with email/password or Google sign-in
- **Challenge Management**: Create, edit, and manage 28-day challenges
- **Activity Tracking**: Track completion of daily challenge activities
- **Challenge Sharing**: Invite others to join your challenges via invitation links
- **User Profiles**: Customize your profile with a display name and personalized color
- **Dashboard**: View all your active and completed challenges in one place
- **Dark Mode**: Follows the system theme by default; toggle System / Light / Dark from the header
- **Installable PWA**: Add to Home Screen on mobile or install on desktop (online-only, no offline cache)
- **Push Notifications**: From a challenge page, tap the bell to get a 20:00 local-time reminder on days you haven't opened the app, and a notice when someone joins the challenge

## Tech Stack

- **Frontend**: React with TypeScript
- **Build Tool**: Vite
- **Backend/Database**: Supabase (Auth and Postgres)
- **Push notifications and hosting**: Firebase (Cloud Messaging and Hosting)
- **Routing**: React Router DOM
- **Styling**: TailwindCSS
- **Icons**: Lucide React

## Prerequisites

- Node.js (v20 or later)
- pnpm
- A Supabase project, and a Firebase project for push notifications and hosting (for your own deployment)

## Getting Started

### 1. Clone the repository

```bash
git clone <repository-url>
cd 28-days-challenge
```

### 2. Install dependencies

```bash
pnpm install
```

### 3. Supabase Setup (for your own deployment)

Accounts and data live in Supabase. For your own deployment:

1. Create a project at [supabase.com](https://supabase.com/)
2. Run the SQL files in `supabase/migrations/` in order (SQL Editor, or `supabase db push`)
3. In Authentication, enable the Email and Google providers, and add your site URL (and `http://localhost:5173`) to the redirect URLs
4. Put your project URL and publishable key in `src/supabase/config.ts`

Firebase is still used for push notifications (Cloud Messaging) and hosting: its web configuration is in `src/firebase/config.ts`.

#### Moving existing data from Firebase

The **Import from Firebase** workflow (Actions tab) copies accounts, profiles, challenges, completions and reminder settings from the old Firebase project into Supabase. It needs the `SUPABASE_SERVICE_ROLE_KEY` repository secret. Run it with **dry run** first to see the counts, then without. It only reads Firebase and can be run again safely. Passwords cannot be copied: people who signed in with a password use **Forgot password?** once, and Google sign-in keeps working.

### 4. Start the development server

```bash
pnpm dev
```

The application will be available at [http://localhost:5173](http://localhost:5173)

## Notifications

Push notifications are sent through Firebase Cloud Messaging by `scripts/notifications/send.js`. A GitHub Actions workflow (`.github/workflows/notifications.yml`) runs it every 15 minutes, so the free Spark plan is enough (no Cloud Functions). Each run:

- sends a reminder from 20:00 in each user's local time, if they have notifications on for an active challenge and haven't opened the app that day (at most once a day)
- notifies participants who have notifications on when someone new joins the challenge

Setup: the workflow reuses the `FIREBASE_SERVICE_ACCOUNT_DAYS_CHALLENGE_96F21` secret (the same service account the Hosting deploy uses), which needs the **Firebase Cloud Messaging Admin** role in Google Cloud IAM, and reads the data from Supabase with the `SUPABASE_SERVICE_ROLE_KEY` repository secret (the project's secret key, from Supabase → Project Settings → API keys). You can run the workflow by hand from the Actions tab (**Run workflow**).

Notes:

- GitHub's scheduled runs can start a few minutes late, so reminders arrive shortly after 20:00.
- GitHub pauses scheduled workflows in public repos after 60 days without repository activity. Re-enable it from the Actions tab if that happens.
- On iOS/iPadOS (16.4+), push notifications only work after the app is added to the Home Screen and opened from there.

## Building for Production

```bash
pnpm build
```

This will create a production-ready build in the `dist` directory.

To preview the production build locally:

```bash
pnpm serve
```

## Project Structure

- `src/components/`: React components organized by feature
- `src/context/`: React Context for state management
- `src/supabase/`: Supabase client, data services and reminder settings
- `src/firebase/`: Firebase app configuration (push notifications only)
- `supabase/migrations/`: database schema, access rules and functions
- `src/hooks/`: Custom React hooks
- `src/types/`: TypeScript type definitions
- `src/utils/`: Utility functions