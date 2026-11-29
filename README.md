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
- **Backend/Database**: Firebase (Authentication and Firestore)
- **Routing**: React Router DOM
- **Styling**: TailwindCSS
- **Icons**: Lucide React

## Prerequisites

- Node.js (v20 or later)
- pnpm
- A Firebase account (for your own deployment)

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

### 3. Firebase Setup (for your own deployment)

This project uses Firebase for authentication and data storage. The repository includes a configuration with demo credentials, but for your own deployment:

1. Create a new project in the [Firebase Console](https://console.firebase.google.com/)
2. Enable Authentication (Email/Password and Google providers)
3. Create a Firestore database
4. Get your Firebase configuration from Project Settings
5. Update the configuration in `src/firebase/config.ts`

### 4. Start the development server

```bash
pnpm dev
```

The application will be available at [http://localhost:5173](http://localhost:5173)

## Notifications (Cloud Functions)

Push notifications are sent by Cloud Functions in `functions/` via Firebase Cloud Messaging:

- `dailyChallengeReminder`: runs every 15 minutes and sends a reminder at 20:00 in each user's local time if they have notifications on for an active challenge and haven't opened the app that day.
- `notifyNewParticipant`: when someone joins a challenge, notifies the other participants who have notifications on for it.

Setup (one time):

1. The Firebase project must be on the **Blaze** plan (required for Cloud Functions and Cloud Scheduler).
2. Add the `notificationSettings` rule from `firestore.rules.example` to your Firestore security rules.
3. Deploy the functions:

```bash
cd functions && npm install && cd ..
firebase deploy --only functions
```

The GitHub workflows only deploy Hosting, so redeploy functions manually when `functions/` changes.

On iOS/iPadOS (16.4+), push notifications only work after the app is added to the Home Screen and opened from there.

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
- `src/firebase/`: Firebase configuration and utility functions
- `src/hooks/`: Custom React hooks
- `src/types/`: TypeScript type definitions
- `src/utils/`: Utility functions