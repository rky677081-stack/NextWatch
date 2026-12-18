# NextWatch

A clean, mobile-friendly web app that suggests what to watch across **Movies**, **Web Series**, **K-Dramas**, and **C-Dramas**, powered by the TMDB API.

## Features

- **4 Categories**: Movies, Web Series, K-Dramas (`ko`), and C-Dramas (`zh`).
- **Genre Matching**: Pick one or more genres, click **Suggest**, and get 3–6 ranked recommendations with a match count and **match %** bar.
- **Session History & "Show another"**: Skips titles you have already seen in your current session.
- **Search**: Search titles by name within the active tab.
- **Watch Later**: Save titles in your browser (`localStorage`), grouped by category.
- **Dynamic Ambient Background**: Soft gradient and slow particles that smoothly shift to match the active or hovered title's theme colors (respects `prefers-reduced-motion`).
- **Light & Dark Theme**: Light theme by default with a light/dark toggle.
- **24-Hour Backend Cache**: Express backend proxies all TMDB requests, caches replies for 24 hours, and falls back to cached data with a clear warning if TMDB is unreachable.

## Getting a Free TMDB API Key

1. Create a free account at [The Movie Database (TMDB)](https://www.themoviedb.org/signup).
2. Go to **Settings -> API** (or visit [TMDB Developer Portal](https://developer.themoviedb.org/)) and request an API key (choose **Developer**).
3. Copy your **API Key** (v3 auth) or **API Read Access Token**.

## Setup & Start

1. Install dependencies:
   ```bash
   npm install
   ```

2. Create a `.env` file from the example:
   ```bash
   cp .env.example .env
   ```
   Open `.env` and replace `your_tmdb_api_key_here` with your TMDB key:
   ```env
   TMDB_API_KEY=your_actual_key_here
   PORT=4000
   ```

3. Start the project with one command:
   ```bash
   npm start
   ```

4. Open [http://localhost:4000](http://localhost:4000) in your browser.

## Attribution

This product uses the TMDB API but is not endorsed or certified by TMDB. All movie, TV series, poster, and genre data comes from [The Movie Database (TMDB)](https://www.themoviedb.org/).
# NextWatch
