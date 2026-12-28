# deutschdrill

DeutschDrill is a mobile-friendly, installable Progressive Web App built with Vue 3 and Vite. The app shell is precached for offline use. The home dashboard lists available grammar concepts and shows overall and per-concept progress. The interface is available in English and German; exercise prompts remain in German. Its first lesson drills verbs with prepositions using fill-in-the-blank, multiple-choice, and sentence-rewrite questions.

The service worker is enabled in production builds. Deployed installations require HTTPS; localhost is treated as a secure context for development.

The GitHub Actions workflow deploys the site to GitHub Pages when changes are pushed to `main` or when manually triggered. It uses the Pages-provided base path, so project sites and user/organization sites build with the correct asset and service-worker URLs. Ensure GitHub Pages is enabled with GitHub Actions as its publishing source in the repository settings.

## Adding concepts and questions

The dashboard catalog lives in `src/data/concepts.json`. A concept appears when it has at least one matching question in the combined question data; use the same concept `id` in both the catalog and question entries. Concept titles and descriptions have English and German UI translations.

Starter questions live in `src/data/questions.json`. The verb–preposition entries from `verbsWprepositions.csv` are deduplicated and stored in `src/data/verbs-with-prepositions.questions.json`. The app combines the two files, with three questions for each of the 295 unique verb–preposition pairs, counting matching starter questions.

- Complete-sentence translations are stored in `src/data/english-sentence-translations.json`. They appear in English only after a correct answer; phrase-only prompts and incorrect answers do not reveal translations.
- `fill_blank`: `prompt` and `acceptedAnswers`
- `multiple_choice`: `instruction`, `prompt`, `options`, and `answer`
- `rewrite`: `instruction`, `sentence`, and `acceptedAnswers`

Questions share `id`, `concept`, `level`, and `type` fields; `shortLabel` and `explanation` are optional.

The Vue practice screen renders each type and checks answers. Learners can filter by question mode and CEFR level, choose how many questions to answer per session, or use mixed mode. Questions are shuffled without repeats for each session. Missed questions are saved in a mistake list and retried once at the end of that session. The Fix Mistakes drill tracks consecutive correct answers and removes a question after two. Correctly answered question IDs, mistakes, and the selected interface language are saved in the browser's local storage; question content itself remains in the bundled JSON.

## Recommended IDE Setup

[VS Code](https://code.visualstudio.com/) + [Vue (Official)](https://marketplace.visualstudio.com/items?itemName=Vue.volar) (and disable Vetur).

## Recommended Browser Setup

- Chromium-based browsers (Chrome, Edge, Brave, etc.):
  - [Vue.js devtools](https://chromewebstore.google.com/detail/vuejs-devtools/nhdogjmejiglipccpnnnanhbledajbpd)
  - [Turn on Custom Object Formatter in Chrome DevTools](http://bit.ly/object-formatters)
- Firefox:
  - [Vue.js devtools](https://addons.mozilla.org/en-US/firefox/addon/vue-js-devtools/)
  - [Turn on Custom Object Formatter in Firefox DevTools](https://fxdx.dev/firefox-devtools-custom-object-formatters/)

## Customize configuration

See [Vite Configuration Reference](https://vite.dev/config/).

## Project Setup

```sh
npm install
```

### Compile and Hot-Reload for Development

```sh
npm run dev
```

### Compile and Minify for Production

```sh
npm run build
```
