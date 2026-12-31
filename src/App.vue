<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import concepts from './data/concepts.json'
import starterQuestions from './data/questions.json'
import generatedQuestions from './data/verbs-with-prepositions.questions.json'
import prepositionEntries from './data/prepositions.json'
import englishSentenceTranslations from './data/english-sentence-translations.json'
import { translations } from './i18n'

const STORAGE_KEY = 'deutschdrill.progress.v1'
const LANGUAGE_STORAGE_KEY = 'deutschdrill.language.v1'
const THEME_STORAGE_KEY = 'deutschdrill.theme.v1'
const MISTAKES_STORAGE_KEY = 'deutschdrill.mistakes.v1'
const LANGUAGE_LEVEL_ORDER = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2']
const prepositionQuestions = prepositionEntries.flatMap((entry) =>
  entry.examples.flatMap((example) => {
    const id = `prepositions-${String(entry.row).padStart(3, '0')}-${example.id}`
    const questionFields = {
      concept: 'prepositions',
      level: entry.level,
      preposition: entry.preposition,
      prepositionType: entry.prepositionType,
      grammaticalCase: entry.grammaticalCase,
      shortLabel: entry.preposition,
      prompt: example.prompt,
    }

    return [
      {
        ...questionFields,
        id: `${id}-fill`,
        type: 'fill_blank',
        instruction: 'Ergänze die passende Präposition.',
        acceptedAnswers: [example.answer],
      },
      {
        ...questionFields,
        id: `${id}-choice`,
        type: 'multiple_choice',
        instruction: 'Wähle die passende Präposition.',
        options: example.options,
        answer: example.answer,
      },
    ]
  }),
)
const questions = [...starterQuestions, ...generatedQuestions, ...prepositionQuestions]
const questionIds = new Set(questions.map((question) => question.id))

function loadLanguage() {
  try {
    return localStorage.getItem(LANGUAGE_STORAGE_KEY) === 'en' ? 'en' : 'de'
  } catch (error) {
    console.error('Could not load the saved language preference.', error)
    return 'de'
  }
}

function loadThemePreference() {
  try {
    const saved = localStorage.getItem(THEME_STORAGE_KEY)
    return ['system', 'light', 'dark'].includes(saved) ? saved : 'system'
  } catch (error) {
    console.error('Could not load the saved theme preference.', error)
    return 'system'
  }
}

function loadProgress() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]')
    return Array.isArray(saved) ? saved.filter((id) => questionIds.has(id)) : []
  } catch (error) {
    console.error('Could not load saved quiz progress.', error)
    return []
  }
}

function loadMistakes() {
  try {
    const saved = JSON.parse(localStorage.getItem(MISTAKES_STORAGE_KEY) ?? '[]')
    if (!Array.isArray(saved)) return []

    const validMistakes = new Map()
    saved.forEach((mistake) => {
      if (
        mistake &&
        questionIds.has(mistake.id) &&
        Number.isInteger(mistake.correctStreak) &&
        mistake.correctStreak >= 0 &&
        mistake.correctStreak < 2
      ) {
        validMistakes.set(mistake.id, {
          id: mistake.id,
          correctStreak: mistake.correctStreak,
        })
      }
    })
    return [...validMistakes.values()]
  } catch (error) {
    console.error('Could not load saved mistakes.', error)
    return []
  }
}

const masteredQuestionIds = ref(loadProgress())
const mistakeList = ref(loadMistakes())
const language = ref(loadLanguage())
const themePreference = ref(loadThemePreference())
const colorSchemeQuery = window.matchMedia('(prefers-color-scheme: dark)')
const systemPrefersDark = ref(colorSchemeQuery.matches)
const resolvedTheme = computed(() =>
  themePreference.value === 'system'
    ? systemPrefersDark.value
      ? 'dark'
      : 'light'
    : themePreference.value,
)
const currentView = ref('dashboard')
const activeConceptId = ref(null)
const practiceMode = ref('mixed')
const selectedPrepositionType = ref('all')
const selectedLevel = ref('all')
const sessionQuestionLimit = ref(10)
const questionIndex = ref(0)
const attemptQuestions = ref([])
const sessionPhase = ref('session')
const sessionMistakeIds = ref([])
const sessionComplete = ref(false)
const mistakeDrillActive = ref(false)
const mistakeDrillComplete = ref(false)
const answer = ref('')
const checked = ref(false)
const progressStorageError = ref(false)
const languageStorageError = ref(false)
const themeStorageError = ref(false)
const mistakeStorageError = ref(false)
const filtersVisible = ref(true)
const updateAvailable = ref(false)
let serviceWorkerRegistration
let updateRequested = false
let updateReloading = false
let updateFoundListener
let controllerChangeListener
let installingWorker
let installingStateChangeListener

const conceptCards = computed(() =>
  concepts
    .map((concept) => {
      const conceptQuestions = questions.filter((item) => item.concept === concept.id)
      const masteredCount = conceptQuestions.filter((item) =>
        masteredQuestionIds.value.includes(item.id),
      ).length

      return {
        ...concept,
        questionCount: conceptQuestions.length,
        masteredCount,
        progress: conceptQuestions.length
          ? Math.round((masteredCount / conceptQuestions.length) * 1000) / 10
          : 0,
      }
    })
    .filter((concept) => concept.questionCount > 0),
)
const activeConcept = computed(
  () => concepts.find((concept) => concept.id === activeConceptId.value),
)
const conceptQuestions = computed(() =>
  questions.filter((item) => item.concept === activeConceptId.value),
)
const availablePrepositionTypes = computed(() => {
  const types = [...new Set(conceptQuestions.value.map((item) => item.prepositionType).filter(Boolean))]
  return [{ id: 'all', label: 'allTypes' }, ...types.map((type) => ({ id: type, label: type }))]
})
const typedQuestions = computed(() =>
  conceptQuestions.value.filter(
    (item) =>
      selectedPrepositionType.value === 'all' ||
      item.prepositionType === selectedPrepositionType.value,
  ),
)
const levelQuestions = computed(() =>
  typedQuestions.value.filter(
    (item) => selectedLevel.value === 'all' || item.level === selectedLevel.value,
  ),
)
const availableLanguageLevels = computed(() => {
  const levels = [...new Set(typedQuestions.value.map((item) => item.level))].sort(
    (left, right) => LANGUAGE_LEVEL_ORDER.indexOf(left) - LANGUAGE_LEVEL_ORDER.indexOf(right),
  )

  return [{ id: 'all', label: 'allLevels' }, ...levels.map((level) => ({ id: level, label: level }))]
})
const practiceModeOptions = [
  { id: 'mixed', label: 'mixedMode' },
  { id: 'fill_blank', label: 'fillBlank' },
  { id: 'multiple_choice', label: 'multipleChoice' },
  { id: 'rewrite', label: 'rewrite' },
]
const availablePracticeModes = computed(() => {
  const availableTypes = new Set(levelQuestions.value.map((item) => item.type))
  return practiceModeOptions.filter(
    (mode) => mode.id === 'mixed' || availableTypes.has(mode.id),
  )
})
const activeQuestions = computed(() =>
  levelQuestions.value.filter(
    (item) => practiceMode.value === 'mixed' || item.type === practiceMode.value,
  ),
)
const sessionQuestionCount = computed(() =>
  Math.min(sessionQuestionLimit.value, activeQuestions.value.length),
)
const mistakeQuestions = computed(() =>
  mistakeList.value
    .map((mistake) => questions.find((item) => item.id === mistake.id))
    .filter(Boolean),
)
const question = computed(() => attemptQuestions.value[questionIndex.value])
const nextActionLabel = computed(() => {
  const isLastQuestion = questionIndex.value + 1 === attemptQuestions.value.length
  if (!isLastQuestion) return 'nextQuestion'
  if (sessionPhase.value === 'mistake_drill') return 'finishMistakeRound'
  if (sessionPhase.value === 'session' && sessionMistakeIds.value.length) {
    return 'reviewSessionMistakes'
  }
  return 'finishSession'
})
const activeMasteredCount = computed(
  () =>
    activeQuestions.value.filter((item) => masteredQuestionIds.value.includes(item.id)).length,
)
const overallProgress = computed(() =>
  questions.length
    ? Math.round((masteredQuestionIds.value.length / questions.length) * 1000) / 10
    : 0,
)
const storageError = computed(
  () =>
    progressStorageError.value ||
    languageStorageError.value ||
    themeStorageError.value ||
    mistakeStorageError.value,
)
const isCorrect = computed(() => {
  if (!checked.value || !question.value) return false
  const expected =
    question.value.type === 'multiple_choice'
      ? question.value.answer
      : question.value.acceptedAnswers

  const normalizedAnswer = normalize(answer.value)
  return Array.isArray(expected)
    ? expected.some((value) => normalize(value) === normalizedAnswer)
    : normalize(expected) === normalizedAnswer
})
const englishTranslation = computed(() => {
  if (!checked.value || !isCorrect.value || !question.value) return ''

  const generatedSentenceId = question.value.id.match(
    /^(csv-vp-\d+)-context-(?:fill|choice)$/,
  )
  const prepositionSentenceId = question.value.id.match(
    /^(prepositions-\d{3}-(?:example|similar))-(?:fill|choice)$/,
  )
  const translationKey =
    generatedSentenceId?.[1] ?? prepositionSentenceId?.[1] ?? question.value.id
  return englishSentenceTranslations[translationKey] ?? ''
})
function t(key) {
  return translations[language.value][key]
}

function formatOption(option) {
  const blankStartsSentence = /^\s*(?:["'„“«(\[]\s*)*___/u.test(question.value?.prompt ?? '')
  if (!blankStartsSentence) return option

  const [firstCharacter, ...remainingCharacters] = Array.from(option)
  return firstCharacter
    ? `${firstCharacter.toLocaleUpperCase('de')}${remainingCharacters.join('')}`
    : option
}

function normalize(value) {
  return value.trim().normalize('NFC').replace(/\s+/g, ' ').toLocaleLowerCase('de')
}

function persistProgress() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(masteredQuestionIds.value))
    progressStorageError.value = false
  } catch (error) {
    console.error('Could not save quiz progress.', error)
    progressStorageError.value = true
  }
}

function persistMistakes() {
  try {
    localStorage.setItem(MISTAKES_STORAGE_KEY, JSON.stringify(mistakeList.value))
    mistakeStorageError.value = false
  } catch (error) {
    console.error('Could not save the mistake list.', error)
    mistakeStorageError.value = true
  }
}

watch(masteredQuestionIds, persistProgress, { deep: true })
watch(mistakeList, persistMistakes, { deep: true })
function updateSystemColorScheme(event) {
  systemPrefersDark.value = event.matches
}

onMounted(() => {
  colorSchemeQuery.addEventListener('change', updateSystemColorScheme)

  if (import.meta.env.PROD && 'serviceWorker' in navigator) {
    controllerChangeListener = () => {
      if (updateRequested && !updateReloading) {
        updateReloading = true
        window.location.reload()
      }
    }
    navigator.serviceWorker.addEventListener('controllerchange', controllerChangeListener)

    navigator.serviceWorker.ready.then((registration) => {
      serviceWorkerRegistration = registration
      if (registration.waiting && navigator.serviceWorker.controller) {
        updateAvailable.value = true
      }

      updateFoundListener = () => {
        if (installingWorker && installingStateChangeListener) {
          installingWorker.removeEventListener('statechange', installingStateChangeListener)
        }
        installingWorker = registration.installing
        if (!installingWorker) return

        installingStateChangeListener = () => {
          if (installingWorker.state === 'installed' && navigator.serviceWorker.controller) {
            updateAvailable.value = true
          }
        }
        installingWorker.addEventListener('statechange', installingStateChangeListener)
        installingStateChangeListener()
      }
      registration.addEventListener('updatefound', updateFoundListener)
      updateFoundListener()

      registration.update().catch((error) => {
        console.error('Could not check for app updates.', error)
      })
    })
  }
})

onBeforeUnmount(() => {
  colorSchemeQuery.removeEventListener('change', updateSystemColorScheme)
  if (serviceWorkerRegistration && updateFoundListener) {
    serviceWorkerRegistration.removeEventListener('updatefound', updateFoundListener)
  }
  if (installingWorker && installingStateChangeListener) {
    installingWorker.removeEventListener('statechange', installingStateChangeListener)
  }
  if (controllerChangeListener && 'serviceWorker' in navigator) {
    navigator.serviceWorker.removeEventListener('controllerchange', controllerChangeListener)
  }
})

function updateApp() {
  const waitingWorker = serviceWorkerRegistration?.waiting
  if (!waitingWorker) {
    updateAvailable.value = false
    return
  }

  updateRequested = true
  waitingWorker.postMessage({ type: 'SKIP_WAITING' })
}

function dismissUpdatePrompt() {
  updateAvailable.value = false
}

watch(
  [themePreference, systemPrefersDark],
  () => {
    document.documentElement.dataset.theme = resolvedTheme.value
    document.documentElement.style.colorScheme = resolvedTheme.value
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute('content', resolvedTheme.value === 'dark' ? '#151c18' : '#f5f7f5')
  },
  { immediate: true },
)

watch(themePreference, (value) => {
  try {
    localStorage.setItem(THEME_STORAGE_KEY, value)
    themeStorageError.value = false
  } catch (error) {
    console.error('Could not save the theme preference.', error)
    themeStorageError.value = true
  }
})

watch(
  language,
  (value) => {
    document.documentElement.lang = value
    document.title = translations[value].documentTitle

    try {
      localStorage.setItem(LANGUAGE_STORAGE_KEY, value)
      languageStorageError.value = false
    } catch (error) {
      console.error('Could not save the language preference.', error)
      languageStorageError.value = true
    }
  },
  { immediate: true },
)

function recordMistake(questionId) {
  const existing = mistakeList.value.find((mistake) => mistake.id === questionId)
  if (existing) {
    mistakeList.value = mistakeList.value.map((mistake) =>
      mistake.id === questionId ? { ...mistake, correctStreak: 0 } : mistake,
    )
  } else {
    mistakeList.value = [...mistakeList.value, { id: questionId, correctStreak: 0 }]
  }
}

function recordMistakeCorrection(questionId, correct) {
  const existing = mistakeList.value.find((mistake) => mistake.id === questionId)
  if (!existing) return

  if (!correct) {
    recordMistake(questionId)
    return
  }

  const nextStreak = existing.correctStreak + 1
  mistakeList.value =
    nextStreak >= 2
      ? mistakeList.value.filter((mistake) => mistake.id !== questionId)
      : mistakeList.value.map((mistake) =>
          mistake.id === questionId ? { ...mistake, correctStreak: nextStreak } : mistake,
        )
}

function mistakeCorrectStreak(questionId) {
  return mistakeList.value.find((mistake) => mistake.id === questionId)?.correctStreak ?? 0
}

function checkAnswer() {
  if (!answer.value.trim()) return
  checked.value = true

  if (isCorrect.value && !masteredQuestionIds.value.includes(question.value.id)) {
    masteredQuestionIds.value = [...masteredQuestionIds.value, question.value.id]
  }

  if (!isCorrect.value) {
    recordMistake(question.value.id)
    if (sessionPhase.value === 'session' && !sessionMistakeIds.value.includes(question.value.id)) {
      sessionMistakeIds.value = [...sessionMistakeIds.value, question.value.id]
    }
  } else if (sessionPhase.value === 'mistake_drill') {
    recordMistakeCorrection(question.value.id, true)
  }
}

function selectOption(option) {
  if (checked.value) return
  answer.value = option
}

function shuffleQuestions(items, previousFirstId) {
  const shuffled = [...items]
  for (let index = shuffled.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(Math.random() * (index + 1))
    ;[shuffled[index], shuffled[swapIndex]] = [shuffled[swapIndex], shuffled[index]]
  }

  if (shuffled.length > 1 && shuffled[0].id === previousFirstId) {
    const swapIndex = 1 + Math.floor(Math.random() * (shuffled.length - 1))
    ;[shuffled[0], shuffled[swapIndex]] = [shuffled[swapIndex], shuffled[0]]
  }

  return shuffled
}

function beginAttempt() {
  attemptQuestions.value = shuffleQuestions(activeQuestions.value, attemptQuestions.value[0]?.id).slice(
    0,
    sessionQuestionCount.value,
  )
  sessionPhase.value = 'session'
  sessionMistakeIds.value = []
  questionIndex.value = 0
  sessionComplete.value = false
  mistakeDrillActive.value = false
  mistakeDrillComplete.value = false
  answer.value = ''
  checked.value = false
}

function beginSessionMistakeReview() {
  const missedQuestions = sessionMistakeIds.value
    .map((id) => questions.find((item) => item.id === id))
    .filter(Boolean)

  attemptQuestions.value = shuffleQuestions(missedQuestions, attemptQuestions.value[0]?.id)
  sessionPhase.value = 'session_review'
  questionIndex.value = 0
  answer.value = ''
  checked.value = false
}

function startMistakeDrill() {
  if (!mistakeQuestions.value.length) return

  attemptQuestions.value = shuffleQuestions(mistakeQuestions.value, attemptQuestions.value[0]?.id)
  sessionPhase.value = 'mistake_drill'
  questionIndex.value = 0
  sessionComplete.value = false
  mistakeDrillActive.value = true
  mistakeDrillComplete.value = false
  answer.value = ''
  checked.value = false
}

function nextQuestion() {
  if (questionIndex.value + 1 < attemptQuestions.value.length) {
    questionIndex.value += 1
    answer.value = ''
    checked.value = false
    return
  }

  if (sessionPhase.value === 'session' && sessionMistakeIds.value.length) {
    beginSessionMistakeReview()
  } else if (sessionPhase.value === 'mistake_drill') {
    mistakeDrillComplete.value = true
  } else {
    sessionComplete.value = true
  }
}

function setPracticeMode(mode) {
  practiceMode.value = mode
  clampSessionQuestionLimit()
  beginAttempt()
}

function setLanguageLevel(level) {
  selectedLevel.value = level
  if (!availablePracticeModes.value.some((mode) => mode.id === practiceMode.value)) {
    practiceMode.value = 'mixed'
  }
  clampSessionQuestionLimit()
  beginAttempt()
}

function setPrepositionType(type) {
  selectedPrepositionType.value = type
  selectedLevel.value = 'all'
  if (!availablePracticeModes.value.some((mode) => mode.id === practiceMode.value)) {
    practiceMode.value = 'mixed'
  }
  clampSessionQuestionLimit()
  beginAttempt()
}

function clampSessionQuestionLimit() {
  sessionQuestionLimit.value = Math.min(
    sessionQuestionLimit.value,
    Math.max(activeQuestions.value.length, 1),
  )
}

function startConcept(conceptId) {
  activeConceptId.value = conceptId
  practiceMode.value = 'mixed'
  selectedPrepositionType.value = 'all'
  selectedLevel.value = 'all'
  filtersVisible.value = true
  clampSessionQuestionLimit()
  beginAttempt()
  currentView.value = 'practice'
}

function openMistakes() {
  currentView.value = 'mistakes'
  mistakeDrillActive.value = false
  mistakeDrillComplete.value = false
}

function returnToMistakeList() {
  mistakeDrillActive.value = false
  mistakeDrillComplete.value = false
  answer.value = ''
  checked.value = false
}

function goToDashboard() {
  answer.value = ''
  checked.value = false
  mistakeDrillActive.value = false
  mistakeDrillComplete.value = false
  currentView.value = 'dashboard'
}
</script>

<template>
  <main class="app-shell">
    <header class="topbar">
      <button class="brand" :aria-label="t('brandHome')" @click="goToDashboard">
        <span class="brand-mark" aria-hidden="true">d.</span>
        <span>deutsch<span class="brand-light">drill</span></span>
      </button>
      <div class="topbar-actions">
        <div class="language-switch" role="group" :aria-label="t('chooseLanguage')">
          <button
            class="language-button"
            :class="{ active: language === 'en' }"
            :aria-label="t('english')"
            :aria-pressed="language === 'en'"
            @click="language = 'en'"
          >
            EN
          </button>
          <button
            class="language-button"
            :class="{ active: language === 'de' }"
            :aria-label="t('german')"
            :aria-pressed="language === 'de'"
            @click="language = 'de'"
          >
            DE
          </button>
        </div>
        <select class="theme-select" v-model="themePreference" :aria-label="t('themeSetting')">
          <option value="system">{{ t('themeSystem') }}</option>
          <option value="light">{{ t('themeLight') }}</option>
          <option value="dark">{{ t('themeDark') }}</option>
        </select>
        <span v-if="currentView === 'practice'" class="level-pill">
          {{ t('grammar') }} · {{ activeConcept.level }}
        </span>
      </div>
    </header>

    <section v-if="currentView === 'dashboard'" class="dashboard" aria-labelledby="dashboard-title">
      <header class="dashboard-intro">
        <p class="eyebrow">{{ t('dashboardEyebrow') }}</p>
        <h1 id="dashboard-title">{{ t('dashboardTitle') }}</h1>
        <p class="dashboard-description">{{ t('dashboardDescription') }}</p>
      </header>

      <section class="overview-card" :aria-label="t('overallProgress')">
        <div class="overview-copy">
          <p class="eyebrow">{{ t('overallProgress') }}</p>
          <strong class="overview-count">{{ masteredQuestionIds.length }} <span>/ {{ questions.length }}</span></strong>
          <span class="overview-detail">{{ t('completedQuestions') }}</span>
        </div>
        <div class="overview-meter">
          <span class="overview-percent">{{ overallProgress }}%</span>
          <div
            class="progress-track overview-track"
            role="progressbar"
            :aria-valuenow="masteredQuestionIds.length"
            :aria-valuemin="0"
            :aria-valuemax="questions.length"
            :aria-label="t('overallProgress')"
          >
            <span :style="{ width: `${overallProgress}%` }" />
          </div>
        </div>
      </section>

      <section class="mistake-summary" :aria-label="t('mistakeList')">
        <div>
          <p class="eyebrow">{{ t('mistakeList') }}</p>
          <strong>{{ mistakeQuestions.length }}</strong>
          <span>{{ t('questionsToReview') }}</span>
        </div>
        <button class="button button-secondary" @click="openMistakes">
          {{ t('practiceMistakes') }}
          <span aria-hidden="true">→</span>
        </button>
      </section>

      <section class="concept-section" aria-labelledby="concepts-title">
        <div class="section-heading">
          <div>
            <h2 id="concepts-title">{{ t('conceptsTitle') }}</h2>
            <p>{{ t('conceptsDescription') }}</p>
          </div>
        </div>

        <div class="concept-grid">
          <button
            v-for="concept in conceptCards"
            :key="concept.id"
            class="concept-card"
            :aria-label="`${t('startConcept')} ${concept.title[language]}`"
            @click="startConcept(concept.id)"
          >
            <span class="concept-level">{{ concept.level }} · {{ concept.questionCount }} {{ t('questionsLabel') }}</span>
            <strong class="concept-title">{{ concept.title[language] }}</strong>
            <span class="concept-description">{{ concept.description[language] }}</span>
            <span class="concept-progress-label">
              <span>{{ concept.masteredCount }} / {{ concept.questionCount }} {{ t('mastered') }}</span>
              <span class="concept-action-label">{{ t('startConcept') }} <span aria-hidden="true">→</span></span>
            </span>
            <span class="progress-track concept-track" aria-hidden="true">
              <span :style="{ width: `${concept.progress}%` }" />
            </span>
          </button>
        </div>
      </section>
    </section>

    <section v-else class="layout" aria-labelledby="page-title">
      <aside class="lesson-panel">
        <button class="back-link" @click="goToDashboard">← {{ t('backToDashboard') }}</button>
        <template v-if="currentView === 'practice'">
          <p class="eyebrow">{{ t('learningPath') }}</p>
          <h1 id="page-title">{{ activeConcept.title[language] }}</h1>
          <p class="lesson-description">{{ activeConcept.description[language] }}</p>

          <div class="lesson-progress">
            <div class="progress-label">
              <span>{{ t('progress') }}</span>
              <strong>{{ activeMasteredCount }} / {{ activeQuestions.length }} {{ t('mastered') }}</strong>
            </div>
            <div
              class="progress-track"
              role="progressbar"
              :aria-valuenow="activeMasteredCount"
              :aria-valuemin="0"
              :aria-valuemax="activeQuestions.length"
              :aria-label="t('masteredQuestions')"
            >
              <span :style="{ width: `${(activeMasteredCount / activeQuestions.length) * 100}%` }" />
            </div>
          </div>

          <button
            class="button button-secondary filters-toggle"
            :aria-expanded="filtersVisible"
            aria-controls="practice-filters"
            @click="filtersVisible = !filtersVisible"
          >
            {{ t(filtersVisible ? 'hideFilters' : 'showFilters') }}
            <span aria-hidden="true">{{ filtersVisible ? '−' : '+' }}</span>
          </button>

          <div
            id="practice-filters"
            class="practice-filters"
            :class="{ 'filters-hidden': !filtersVisible }"
          >
            <section class="practice-mode-filter" :aria-label="t('practiceModes')">
              <p class="eyebrow">{{ t('practiceModes') }}</p>
              <div class="practice-mode-options" role="group" :aria-label="t('practiceModes')">
                <button
                  v-for="mode in availablePracticeModes"
                  :key="mode.id"
                  class="mode-option"
                  :class="{ active: practiceMode === mode.id }"
                  :aria-pressed="practiceMode === mode.id"
                  @click="setPracticeMode(mode.id)"
                >
                  {{ t(mode.label) }}
                </button>
              </div>
            </section>

            <section class="practice-mode-filter" :aria-label="t('languageLevel')">
              <p class="eyebrow">{{ t('languageLevel') }}</p>
              <div class="practice-mode-options" role="group" :aria-label="t('languageLevel')">
                <button
                  v-for="level in availableLanguageLevels"
                  :key="level.id"
                  class="mode-option"
                  :class="{ active: selectedLevel === level.id }"
                  :aria-pressed="selectedLevel === level.id"
                  @click="setLanguageLevel(level.id)"
                >
                  {{ level.id === 'all' ? t(level.label) : level.label }}
                </button>
              </div>
            </section>

            <section
              v-if="availablePrepositionTypes.length > 1"
              class="practice-mode-filter"
              :aria-label="t('prepositionType')"
            >
              <p class="eyebrow">{{ t('prepositionType') }}</p>
              <div class="practice-mode-options" role="group" :aria-label="t('prepositionType')">
                <button
                  v-for="type in availablePrepositionTypes"
                  :key="type.id"
                  class="mode-option"
                  :class="{ active: selectedPrepositionType === type.id }"
                  :aria-pressed="selectedPrepositionType === type.id"
                  @click="setPrepositionType(type.id)"
                >
                  {{ t(type.label) }}
                </button>
              </div>
            </section>

            <section class="practice-mode-filter session-length" :aria-label="t('sessionLength')">
              <div class="session-length-heading">
                <label class="eyebrow" for="session-question-limit">{{ t('sessionLength') }}</label>
                <output for="session-question-limit">{{ sessionQuestionCount }}</output>
              </div>
              <input
                id="session-question-limit"
                v-model.number="sessionQuestionLimit"
                class="session-length-slider"
                type="range"
                min="1"
                :max="activeQuestions.length"
                :aria-label="t('sessionLength')"
                :aria-valuetext="`${sessionQuestionCount} ${t('questionsLabel')}`"
                @change="beginAttempt"
              />
            </section>
          </div>
        </template>
        <template v-else>
          <p class="eyebrow">{{ t('mistakeCorrection') }}</p>
          <h1 id="page-title">{{ t('mistakeList') }}</h1>
          <p class="lesson-description">{{ t('mistakePageDescription') }}</p>
          <div class="lesson-progress">
            <div class="progress-label">
              <span>{{ t('questionsToReview') }}</span>
              <strong>{{ mistakeQuestions.length }}</strong>
            </div>
            <div
              class="progress-track"
              role="progressbar"
              :aria-valuenow="mistakeQuestions.length"
              :aria-valuemin="0"
              :aria-valuemax="Math.max(mistakeQuestions.length, 1)"
              :aria-label="t('questionsToReview')"
            >
              <span :style="{ width: mistakeQuestions.length ? '100%' : '0%' }" />
            </div>
          </div>
          <ul v-if="mistakeQuestions.length" class="mistake-list">
            <li v-for="mistake in mistakeQuestions" :key="mistake.id" class="mistake-item">
              <div class="mistake-item-heading">
                <span>{{ mistake.level }}</span>
                <span>{{ mistakeCorrectStreak(mistake.id) }}/2 {{ t('correctStreak') }}</span>
              </div>
              <p>{{ mistake.type === 'rewrite' ? mistake.sentence : mistake.prompt }}</p>
            </li>
          </ul>
        </template>
      </aside>

      <section class="practice-panel" aria-live="polite">
        <div v-if="currentView === 'mistakes' && !mistakeDrillActive" class="session-complete">
          <template v-if="mistakeQuestions.length">
            <h2>{{ t('practiceMistakes') }}</h2>
            <p>
              {{ mistakeQuestions.length }}
              {{ t(mistakeQuestions.length === 1 ? 'oneQuestionToReview' : 'questionsToReview') }}
            </p>
            <button class="button button-primary" @click="startMistakeDrill">
              {{ t('startMistakeDrill') }}
              <span aria-hidden="true">→</span>
            </button>
          </template>
          <template v-else>
            <h2>{{ t('noMistakes') }}</h2>
            <p>{{ t('noMistakesDescription') }}</p>
            <button class="button button-primary" @click="goToDashboard">
              {{ t('backToDashboard') }}
              <span aria-hidden="true">→</span>
            </button>
          </template>
        </div>
        <div v-else-if="currentView === 'mistakes' && mistakeDrillComplete" class="session-complete">
          <h2>{{ t('correctionRoundComplete') }}</h2>
          <p>
            {{ mistakeQuestions.length }}
            {{ t(mistakeQuestions.length === 1 ? 'oneQuestionToReview' : 'questionsToReview') }}
          </p>
          <button
            v-if="mistakeQuestions.length"
            class="button button-primary"
            @click="startMistakeDrill"
          >
            {{ t('continueMistakePractice') }}
            <span aria-hidden="true">→</span>
          </button>
          <button v-else class="button button-primary" @click="returnToMistakeList">
            {{ t('backToMistakes') }}
            <span aria-hidden="true">→</span>
          </button>
        </div>
        <div v-else-if="currentView === 'practice' && sessionComplete" class="session-complete">
          <h2>{{ t('sessionComplete') }}</h2>
          <p>
            {{ sessionQuestionCount }}
            {{ t(sessionQuestionCount === 1 ? 'oneSessionQuestionDone' : 'sessionQuestionsDone') }}
          </p>
          <p v-if="sessionMistakeIds.length">
            {{ sessionMistakeIds.length }} {{ t('mistakesReviewed') }}
          </p>
          <button class="button button-primary" @click="beginAttempt">
            {{ t('startNewSession') }}
            <span aria-hidden="true">→</span>
          </button>
          <button
            v-if="mistakeQuestions.length"
            class="button button-secondary"
            @click="openMistakes"
          >
            {{ t('practiceMistakes') }}
            <span aria-hidden="true">→</span>
          </button>
        </div>
        <template v-else>
          <div class="practice-heading">
            <span class="question-count">{{ t('questionCount') }} {{ String(questionIndex + 1).padStart(2, '0') }}</span>
            <div class="question-badges">
              <span v-if="question.grammaticalCase" class="case-label">
                {{ t('case') }}: {{ t(question.grammaticalCase) }}
              </span>
              <span class="type-label">
                {{
                  question.type === 'fill_blank'
                    ? t('fillBlank')
                    : question.type === 'multiple_choice'
                      ? t('multipleChoice')
                      : t('rewrite')
                }}
              </span>
            </div>
          </div>

          <h2 class="question-prompt">{{ question.instruction || 'Ergänze die passende Präposition.' }}</h2>
          <p v-if="question.type === 'rewrite'" class="sentence-card">{{ question.sentence }}</p>
          <p v-else class="sentence-card">{{ question.prompt }}</p>

          <div
            v-if="question.type === 'multiple_choice'"
            class="options"
            role="group"
            :aria-label="t('chooseAnswer')"
          >
            <button
              v-for="option in question.options"
              :key="option"
              class="option"
              :class="{ selected: answer === option }"
              :disabled="checked"
              @click="selectOption(option)"
            >
              <span class="option-radio" aria-hidden="true"></span>
              {{ formatOption(option) }}
            </button>
          </div>
          <label v-else class="answer-field">
            <span>{{ question.type === 'rewrite' ? t('yourSentence') : t('yourAnswer') }}</span>
            <input
              v-model="answer"
              :disabled="checked"
              :placeholder="question.type === 'rewrite' ? t('rewritePlaceholder') : t('prepositionPlaceholder')"
              :aria-label="question.type === 'rewrite' ? t('rewriteInputLabel') : t('prepositionInputLabel')"
              @keydown.enter="checkAnswer"
            />
          </label>

          <div v-if="checked" class="feedback" :class="isCorrect ? 'feedback-correct' : 'feedback-incorrect'" role="status">
            <strong>{{ isCorrect ? t('correct') : t('incorrect') }}</strong>
            <span v-if="englishTranslation" class="feedback-translation">
              <strong>{{ t('englishTranslation') }}</strong>
              {{ englishTranslation }}
            </span>
          </div>

          <p v-if="storageError" class="storage-warning" role="status">
            {{ t('storageWarning') }}
          </p>

          <footer class="question-actions">
            <span class="question-position">{{ questionIndex + 1 }} {{ t('of') }} {{ attemptQuestions.length }}</span>
            <div class="action-buttons">
              <button v-if="!checked" class="button button-primary" :disabled="!answer.trim()" @click="checkAnswer">
                {{ t('checkAnswer') }}
                <span aria-hidden="true">→</span>
              </button>
              <button v-else class="button button-primary" @click="nextQuestion">
                {{ t(nextActionLabel) }}
                <span aria-hidden="true">→</span>
              </button>
            </div>
          </footer>
        </template>
      </section>
    </section>
    <aside v-if="updateAvailable" class="update-notice" role="status" aria-live="polite">
      <div class="update-copy">
        <strong>{{ t('updateTitle') }}</strong>
        <p>{{ t('updateDescription') }}</p>
      </div>
      <div class="update-actions">
        <button class="button button-primary" @click="updateApp">{{ t('updateNow') }}</button>
        <button class="button button-secondary" @click="dismissUpdatePrompt">
          {{ t('updateLater') }}
        </button>
      </div>
    </aside>
  </main>
</template>

<style>
:root {
  font-family:
    Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
  color: #202b2a;
  background: #f5f7f5;
  font-synthesis: none;
  text-rendering: optimizeLegibility;
  -webkit-font-smoothing: antialiased;
  -moz-osx-font-smoothing: grayscale;
  font-optical-sizing: auto;
  font-weight: 400;
}

* {
  box-sizing: border-box;
}

body {
  min-width: 320px;
  min-height: 100vh;
  margin: 0;
}

button,
input {
  font: inherit;
}

button {
  cursor: pointer;
}

.app-shell {
  width: min(1120px, calc(100% - 48px));
  margin: 0 auto;
  padding-bottom: 56px;
}

.topbar {
  position: sticky;
  top: 0;
  z-index: 10;
  height: 88px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  background: #f5f7f5;
  border-bottom: 1px solid #e6ebe7;
}

.brand {
  display: inline-flex;
  align-items: center;
  gap: 10px;
  padding: 0;
  border: 0;
  color: #20302b;
  background: transparent;
  font-family: inherit;
  font-size: 19px;
  font-weight: 800;
  letter-spacing: -0.8px;
  text-decoration: none;
}

.brand-mark {
  display: grid;
  width: 34px;
  height: 34px;
  place-items: center;
  border-radius: 11px;
  color: white;
  background: #286d54;
  font-size: 17px;
}

.brand-light {
  color: #63917c;
}

.topbar-actions {
  display: flex;
  align-items: center;
  gap: 10px;
}

.theme-select {
  height: 34px;
  padding: 0 8px;
  border: 1px solid #dfe8e2;
  border-radius: 999px;
  color: #557064;
  background: #fff;
  font-size: 11px;
  font-weight: 600;
}

.language-switch {
  display: flex;
  gap: 2px;
  padding: 3px;
  border: 1px solid #dfe8e2;
  border-radius: 999px;
  background: #fff;
}

.language-button {
  min-width: 34px;
  height: 27px;
  padding: 0 7px;
  border: 0;
  border-radius: 999px;
  color: #71847a;
  background: transparent;
  font-size: 9px;
  font-weight: 700;
}

.language-button.active {
  color: #fff;
  background: #286d54;
}

.level-pill,
.type-label {
  border: 1px solid #dfe8e2;
  border-radius: 999px;
  color: #557064;
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 1.1px;
}

.level-pill {
  padding: 9px 13px;
}

.dashboard {
  padding: 64px 0 0;
}

.dashboard-intro {
  max-width: 700px;
}

.dashboard-intro h1 {
  margin: 15px 0 12px;
  font-family: inherit;
  font-size: clamp(32px, 4vw, 46px);
  font-weight: 700;
  letter-spacing: -2px;
  line-height: 1.12;
}

.dashboard-description {
  max-width: 570px;
  margin: 0;
  color: #75827b;
  font-size: 15px;
  line-height: 1.7;
}

.overview-card {
  display: flex;
  max-width: 860px;
  align-items: center;
  justify-content: space-between;
  gap: 32px;
  margin-top: 34px;
  padding: 24px 28px;
  border: 1px solid #e6ebe7;
  border-radius: 13px;
  background: #fff;
  box-shadow: 0 12px 34px rgb(34 54 43 / 3%);
}

.overview-copy {
  display: grid;
  gap: 5px;
}

.overview-copy .eyebrow {
  margin: 0 0 4px;
}

.overview-count {
  color: #263d32;
  font-family: inherit;
  font-size: 28px;
  font-weight: 700;
  letter-spacing: -1px;
}

.overview-count span {
  color: #8a9990;
  font-size: 18px;
  font-weight: 500;
}

.overview-detail {
  color: #75827b;
  font-size: 12px;
}

.overview-meter {
  display: grid;
  width: min(42%, 340px);
  gap: 10px;
}

.overview-percent {
  justify-self: end;
  color: #3c7258;
  font-size: 13px;
  font-weight: 700;
}

.overview-track {
  height: 7px;
}

.mistake-summary {
  display: flex;
  max-width: 860px;
  align-items: center;
  justify-content: space-between;
  gap: 24px;
  margin-top: 14px;
  padding: 18px 24px;
  border: 1px solid #e6ebe7;
  border-radius: 13px;
  background: #fff;
}

.mistake-summary > div {
  display: grid;
  grid-template-columns: auto 1fr;
  align-items: center;
  gap: 4px 12px;
}

.mistake-summary .eyebrow {
  grid-column: 1 / -1;
  margin: 0 0 3px;
}

.mistake-summary strong {
  color: #263d32;
  font-size: 22px;
}

.mistake-summary span {
  color: #75827b;
  font-size: 12px;
}

.button.button-secondary {
  border: 1px solid #dfe8e2;
  color: #2c6e53;
  background: #fff;
}

.button.button-secondary:hover {
  border-color: #a9c5b3;
  background: #f5f9f6;
}

.concept-section {
  margin-top: 44px;
}

.section-heading h2 {
  margin: 0;
  font-family: inherit;
  font-size: 21px;
  font-weight: 700;
  letter-spacing: -0.5px;
}

.section-heading p {
  margin: 7px 0 0;
  color: #7a8980;
  font-size: 13px;
  line-height: 1.6;
}

.concept-grid {
  display: grid;
  max-width: 860px;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 290px), 1fr));
  gap: 14px;
  margin-top: 19px;
}

.concept-card {
  display: flex;
  min-width: 0;
  flex-direction: column;
  align-items: stretch;
  padding: 22px;
  border: 1px solid #e4eae5;
  border-radius: 12px;
  color: #263a30;
  background: #fff;
  text-align: left;
  box-shadow: 0 9px 26px rgb(34 54 43 / 3%);
  transition: border-color 140ms ease, box-shadow 140ms ease, transform 140ms ease;
}

.concept-card:hover {
  transform: translateY(-2px);
  border-color: #b7cfc0;
  box-shadow: 0 14px 30px rgb(34 54 43 / 7%);
}

.concept-card:focus-visible,
.back-link:focus-visible,
.brand:focus-visible {
  outline: 3px solid rgb(66 131 101 / 30%);
  outline-offset: 3px;
}

.concept-level {
  color: #75877c;
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.6px;
  text-transform: uppercase;
}

.concept-title {
  margin-top: 12px;
  font-family: inherit;
  font-size: 18px;
  font-weight: 700;
  letter-spacing: -0.4px;
  line-height: 1.35;
}

.concept-description {
  min-height: 42px;
  margin-top: 7px;
  color: #75827b;
  font-size: 12px;
  line-height: 1.6;
}

.concept-progress-label {
  display: flex;
  justify-content: space-between;
  gap: 12px;
  margin-top: 22px;
  color: #68786f;
  font-size: 10px;
}

.concept-action-label {
  color: #337454;
  font-weight: 700;
}

.concept-track {
  height: 5px;
  margin-top: 9px;
}

.back-link {
  margin: 0 0 25px;
  padding: 0;
  border: 0;
  color: #557064;
  background: transparent;
  font-size: 12px;
  font-weight: 600;
}

.layout {
  display: grid;
  grid-template-columns: 310px minmax(0, 1fr);
  gap: 64px;
  padding: 70px 0 0;
}

.lesson-panel {
  padding-top: 10px;
}

.eyebrow,
.question-count {
  color: #71847a;
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 1.4px;
}

.lesson-panel h1 {
  margin: 16px 0 14px;
  font-family: inherit;
  font-size: clamp(29px, 3vw, 36px);
  font-weight: 700;
  letter-spacing: -1.7px;
  line-height: 1.16;
}

.lesson-description {
  max-width: 280px;
  margin: 0;
  color: #75827b;
  font-size: 14px;
  line-height: 1.7;
}

.lesson-progress {
  margin: 38px 0 24px;
}

.progress-label {
  display: flex;
  justify-content: space-between;
  margin-bottom: 10px;
  color: #66776e;
  font-size: 11px;
}

.progress-label strong {
  color: #344c40;
  font-weight: 600;
}

.progress-track {
  height: 5px;
  overflow: hidden;
  border-radius: 5px;
  background: #e4eae5;
}

.progress-track span {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: #428365;
  transition: width 180ms ease;
}

.practice-mode-filter {
  margin-top: 25px;
}

.practice-mode-filter .eyebrow {
  margin: 0 0 11px;
}

.practice-mode-options {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 7px;
}

.mode-option {
  min-height: 40px;
  padding: 8px 9px;
  border: 1px solid #e1e8e2;
  border-radius: 8px;
  color: #65756c;
  background: #fff;
  font-size: 10px;
  font-weight: 600;
  line-height: 1.35;
}

.mode-option:hover {
  border-color: #a9c5b3;
}

.mode-option.active {
  border-color: #b7d0bf;
  color: #285d46;
  background: #edf4ef;
}

.session-length-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.session-length-heading .eyebrow {
  margin: 0;
}

.session-length-heading output {
  color: #285d46;
  font-size: 13px;
  font-weight: 700;
}

.session-length-slider {
  width: 100%;
  margin: 14px 0 0;
  accent-color: #428365;
  cursor: pointer;
}

.button.filters-toggle {
  display: none;
}

.mistake-list {
  display: grid;
  max-height: min(44vh, 430px);
  gap: 9px;
  overflow-y: auto;
  margin: 20px 0 0;
  padding: 0 4px 0 0;
  list-style: none;
}

.mistake-item {
  padding: 11px 12px;
  border: 1px solid #e5ebe6;
  border-radius: 9px;
  background: #fff;
}

.mistake-item-heading {
  display: flex;
  justify-content: space-between;
  gap: 10px;
  color: #728379;
  font-size: 10px;
  font-weight: 600;
}

.mistake-item p {
  margin: 8px 0 0;
  color: #344a3e;
  font-size: 12px;
  line-height: 1.5;
}

.practice-panel {
  min-width: 0;
  padding: 32px 36px 26px;
  border: 1px solid #e6ebe7;
  border-radius: 15px;
  background: #fff;
  box-shadow: 0 12px 34px rgb(34 54 43 / 4%);
}

.session-complete {
  display: flex;
  min-height: 320px;
  flex-direction: column;
  align-items: flex-start;
  justify-content: center;
}

.session-complete h2 {
  margin: 0;
  color: #263d32;
  font-size: clamp(23px, 3vw, 30px);
  letter-spacing: -0.8px;
}

.session-complete p {
  margin: 10px 0 24px;
  color: #75827b;
  font-size: 14px;
}

.practice-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.question-badges {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 7px;
}

.case-label {
  padding: 7px 10px;
  border: 1px solid #dfe8e2;
  border-radius: 999px;
  color: #557064;
  font-size: 9px;
  font-weight: 700;
  letter-spacing: 0.5px;
}

.type-label {
  padding: 7px 10px;
  font-size: 9px;
  letter-spacing: 0.9px;
}

.question-prompt {
  margin: 38px 0 17px;
  font-family: 'Manrope', sans-serif;
  font-size: clamp(19px, 2.5vw, 25px);
  font-weight: 700;
  letter-spacing: -0.8px;
  line-height: 1.35;
}

.sentence-card {
  margin: 0;
  padding: 22px 20px;
  border: 1px solid #e8eee9;
  border-radius: 10px;
  background: #f8faf8;
  color: #33463b;
  font-size: 17px;
  line-height: 1.6;
}

.options {
  display: grid;
  gap: 9px;
  margin-top: 18px;
}

.option {
  display: flex;
  min-height: 48px;
  align-items: center;
  gap: 12px;
  padding: 0 14px;
  border: 1px solid #e3e9e4;
  border-radius: 9px;
  color: #3b4b42;
  background: #fff;
  text-align: left;
  transition: border-color 120ms ease, background 120ms ease;
}

.option:hover:not(:disabled),
.option.selected {
  border-color: #75a68c;
  background: #f2f8f4;
}

.option-radio {
  width: 15px;
  height: 15px;
  border: 1.5px solid #c3cec6;
  border-radius: 50%;
}

.option.selected .option-radio {
  border: 4px solid #438365;
}

.answer-field {
  display: grid;
  gap: 9px;
  margin-top: 19px;
  color: #617168;
  font-size: 11px;
  font-weight: 600;
}

.answer-field input {
  width: 100%;
  min-height: 49px;
  padding: 0 14px;
  border: 1px solid #dfe7e1;
  border-radius: 9px;
  outline: none;
  color: #263a30;
  background: white;
  font-size: 14px;
}

.answer-field input:focus {
  border-color: #6a9c7e;
  box-shadow: 0 0 0 3px rgb(90 145 111 / 12%);
}

.answer-field input::placeholder {
  color: #a4afa8;
}

.feedback {
  display: grid;
  gap: 4px;
  margin-top: 16px;
  padding: 12px 14px;
  border-radius: 8px;
  font-size: 12px;
  line-height: 1.5;
}

.feedback-correct {
  color: #306a4c;
  background: #eff8f1;
}

.feedback-incorrect {
  color: #865047;
  background: #fff5f2;
}

.feedback-translation {
  display: block;
  margin-top: 4px;
  color: #51645a;
  font-weight: 400;
}

.feedback-translation strong {
  font-weight: 700;
}

.storage-warning {
  margin: 12px 0 0;
  color: #875442;
  font-size: 12px;
}

.question-actions {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-top: 32px;
  padding-top: 18px;
  border-top: 1px solid #edf0ed;
}

.question-position {
  color: #849188;
  font-size: 11px;
}

.action-buttons {
  display: flex;
  gap: 9px;
}

.button {
  display: inline-flex;
  min-height: 43px;
  align-items: center;
  justify-content: center;
  gap: 12px;
  padding: 0 17px;
  border: 0;
  border-radius: 8px;
  font-size: 12px;
  font-weight: 600;
}

.button-primary {
  color: white;
  background: #286d54;
}

.button-primary:hover:not(:disabled) {
  background: #205a45;
}

.button-primary:disabled {
  cursor: not-allowed;
  opacity: 0.45;
}

.update-notice {
  position: fixed;
  z-index: 20;
  right: 24px;
  bottom: 24px;
  left: 24px;
  display: flex;
  width: min(760px, calc(100% - 48px));
  align-items: center;
  justify-content: space-between;
  gap: 20px;
  margin: 0 auto;
  padding: 18px 20px;
  border: 1px solid #dfe8e2;
  border-radius: 12px;
  background: #fff;
  box-shadow: 0 12px 40px rgb(34 54 43 / 18%);
}

.update-copy strong {
  color: #263d32;
  font-size: 14px;
}

.update-copy p {
  margin: 5px 0 0;
  color: #75827b;
  font-size: 12px;
  line-height: 1.5;
}

.update-actions {
  display: flex;
  flex: 0 0 auto;
  gap: 8px;
}

@media (max-width: 760px) {
  .app-shell {
    width: min(100% - 32px, 580px);
    padding-bottom: 28px;
  }

  .topbar {
    height: 70px;
  }

  .layout {
    min-width: 0;
    grid-template-columns: minmax(0, 1fr);
    gap: 24px;
    padding-top: 30px;
  }

  .dashboard {
    padding-top: 34px;
  }

  .overview-card {
    gap: 20px;
    padding: 20px;
  }

  .concept-section {
    margin-top: 34px;
  }

  .lesson-panel {
    min-width: 0;
    padding-top: 0;
  }

  .lesson-panel h1 {
    margin-top: 10px;
    font-size: 29px;
  }

  .lesson-description {
    max-width: 420px;
  }

  .lesson-progress {
    margin: 20px 0 12px;
  }

  .button.filters-toggle {
    display: flex;
    width: 100%;
    justify-content: space-between;
    margin: 18px 0 0;
  }

  .practice-filters.filters-hidden {
    display: none;
  }

  .topbar-actions {
    gap: 7px;
  }

  .practice-panel {
    padding: 23px 20px 19px;
  }

  .question-prompt {
    margin-top: 27px;
  }

  .update-notice {
    right: 12px;
    bottom: 12px;
    left: 12px;
    width: calc(100% - 24px);
  }
}

@media (max-width: 480px) {
  .level-pill {
    display: none;
  }

  .mistake-summary {
    align-items: flex-start;
    flex-direction: column;
  }

  .mistake-summary .button {
    width: 100%;
  }

  .update-notice {
    align-items: stretch;
    flex-direction: column;
    gap: 12px;
  }

  .update-actions {
    width: 100%;
  }

  .update-actions .button {
    flex: 1;
    padding: 0 10px;
  }
}

@media (max-width: 400px) {
  .app-shell {
    width: calc(100% - 24px);
  }

  .brand {
    gap: 7px;
    font-size: 17px;
  }

  .brand-mark {
    width: 30px;
    height: 30px;
  }

  .topbar-actions {
    gap: 5px;
  }

  .language-button {
    min-width: 30px;
  }

  .theme-select {
    width: 72px;
    padding: 0 5px;
  }

  .level-pill {
    padding: 8px 9px;
    font-size: 9px;
  }

  .practice-panel {
    padding-right: 15px;
    padding-left: 15px;
  }

  .sentence-card {
    padding: 17px 14px;
    font-size: 15px;
  }

  .question-actions {
    align-items: flex-start;
    flex-direction: column;
  }

  .action-buttons,
  .action-buttons .button {
    width: 100%;
  }
}

:root[data-theme='dark'] {
  color-scheme: dark;
  color: #e1e9e3;
  background: #151c18;
}

:root[data-theme='dark'] .topbar {
  border-color: #35433a;
  background: #151c18;
}

:root[data-theme='dark'] .brand {
  color: #e1e9e3;
}

:root[data-theme='dark'] .brand-light,
:root[data-theme='dark'] .concept-action-label,
:root[data-theme='dark'] .overview-percent {
  color: #9ac9ac;
}

:root[data-theme='dark'] .language-switch,
:root[data-theme='dark'] .theme-select,
:root[data-theme='dark'] .overview-card,
:root[data-theme='dark'] .mistake-summary,
:root[data-theme='dark'] .concept-card,
:root[data-theme='dark'] .practice-panel,
:root[data-theme='dark'] .mistake-item,
:root[data-theme='dark'] .option,
:root[data-theme='dark'] .answer-field input,
:root[data-theme='dark'] .button.button-secondary {
  border-color: #39483f;
  background: #1e2923;
}

:root[data-theme='dark'] .theme-select,
:root[data-theme='dark'] .language-button,
:root[data-theme='dark'] .level-pill,
:root[data-theme='dark'] .type-label,
:root[data-theme='dark'] .case-label,
:root[data-theme='dark'] .back-link,
:root[data-theme='dark'] .button.button-secondary {
  color: #a9c8b3;
}

:root[data-theme='dark'] .language-button.active {
  color: #fff;
}

:root[data-theme='dark'] .level-pill,
:root[data-theme='dark'] .type-label,
:root[data-theme='dark'] .case-label {
  border-color: #39483f;
}

:root[data-theme='dark'] .dashboard-description,
:root[data-theme='dark'] .overview-detail,
:root[data-theme='dark'] .mistake-summary span,
:root[data-theme='dark'] .section-heading p,
:root[data-theme='dark'] .concept-level,
:root[data-theme='dark'] .concept-description,
:root[data-theme='dark'] .concept-progress-label,
:root[data-theme='dark'] .eyebrow,
:root[data-theme='dark'] .question-count,
:root[data-theme='dark'] .lesson-description,
:root[data-theme='dark'] .progress-label,
:root[data-theme='dark'] .mistake-item-heading,
:root[data-theme='dark'] .session-complete p,
:root[data-theme='dark'] .answer-field,
:root[data-theme='dark'] .question-position,
:root[data-theme='dark'] .overview-count span {
  color: #9aa99f;
}

:root[data-theme='dark'] .overview-count,
:root[data-theme='dark'] .mistake-summary strong,
:root[data-theme='dark'] .progress-label strong,
:root[data-theme='dark'] .session-complete h2,
:root[data-theme='dark'] .concept-card,
:root[data-theme='dark'] .mistake-item p,
:root[data-theme='dark'] .option,
:root[data-theme='dark'] .answer-field input,
:root[data-theme='dark'] .question-prompt {
  color: #e1e9e3;
}

:root[data-theme='dark'] .button.button-secondary:hover {
  border-color: #587262;
  background: #25352b;
}

:root[data-theme='dark'] .concept-card:hover {
  border-color: #587262;
}

:root[data-theme='dark'] .mode-option.active {
  color: #a9d2b6;
  background: #293d30;
}

:root[data-theme='dark'] .progress-track {
  background: #35433a;
}

:root[data-theme='dark'] .mode-option {
  border-color: #39483f;
  color: #a7b5ac;
  background: #1e2923;
}

:root[data-theme='dark'] .mode-option:hover {
  border-color: #587262;
}

:root[data-theme='dark'] .mode-option.active {
  border-color: #587262;
  color: #b6d8c0;
}

:root[data-theme='dark'] .session-length-heading output {
  color: #a9d2b6;
}

:root[data-theme='dark'] .sentence-card {
  border-color: #39483f;
  color: #d7e2da;
  background: #222d26;
}

:root[data-theme='dark'] .option:hover:not(:disabled),
:root[data-theme='dark'] .option.selected {
  border-color: #668f74;
  background: #293d30;
}

:root[data-theme='dark'] .option-radio {
  border-color: #829389;
}

:root[data-theme='dark'] .answer-field input::placeholder {
  color: #84948a;
}

:root[data-theme='dark'] .feedback-correct {
  color: #a9d4b5;
  background: #20372a;
}

:root[data-theme='dark'] .feedback-incorrect {
  color: #e2aaa0;
  background: #3a2825;
}

:root[data-theme='dark'] .feedback-translation {
  color: #bac9bf;
}

:root[data-theme='dark'] .storage-warning {
  color: #e5b29a;
}

:root[data-theme='dark'] .question-actions {
  border-color: #35433a;
}

:root[data-theme='dark'] .update-notice {
  border-color: #39483f;
  background: #1e2923;
}

:root[data-theme='dark'] .update-copy strong {
  color: #e1e9e3;
}

:root[data-theme='dark'] .update-copy p {
  color: #9aa99f;
}
</style>
