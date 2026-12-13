// Public question data. The host-only answer key stays in answer-key-template.json.
const movieQuestions = [
  { type: "movieFact", prompt: "1. Name the Movie", factPrompt: "2. Where was Kevin's family going on vacation?", pitch: "A next-gen residential security solution with an autonomous junior operator, an agile deterrence roadmap, and 100% home coverage.", poster: { src: "assets/home-alone.jpg", alt: "Home Alone poster artwork with the title removed" } },
  { type: "movieFact", prompt: "1. Name the Movie", factPrompt: "2. What is the dog's name?", pitch: "A challenger-brand transformation that converts a high-friction holiday holdout into a community-first advocate through a heart-share growth strategy.", poster: { src: "assets/the-grinch.jpg", alt: "Grinch poster artwork with the title removed" } },
  { type: "movieFact", prompt: "1. Name the Movie", factPrompt: "2. What is the first gift of Christmas?", pitch: "A premium end-to-end mobility experience that converts one skeptical user into a lifelong believer through an integrated, single-route rail journey.", poster: { src: "assets/polar-express.jpg", alt: "Polar Express poster artwork with the title removed" } },
  { type: "movieFact", prompt: "1. Name the Movie", factPrompt: "2. Which Hans Christian Andersen fairy tale inspired the film?", pitch: "A cross-functional ice strategy led by two sisters, unlocking scalable emotional resilience across a cold-climate kingdom.", poster: { src: "assets/frozen.jpg", alt: "Frozen poster artwork with the title removed" } },
  { type: "movieFact", prompt: "1. Name the Movie", factPrompt: "2. By what date must Lifesavers leave their office after receiving an eviction notice?", pitch: "An agile, empathy-led crisis-support platform with always-on holiday coverage and a highly active stakeholder ecosystem.", poster: { src: "assets/mixed-nuts.png", alt: "Mixed Nuts poster artwork with the title removed" } }
].map((question, index) => ({ ...question, points: (index + 1) * 100 }));

const musicQuestions = [
  { type: "music", prompt: "Listen to the clip. Type the song title and artist.", pitch: "2026 was giving 1976: this disco classic turned 50 and still owned the dance floor." },
  { type: "music", prompt: "Listen to the clip. Type the song title and artist.", pitch: "A 2026 main-character moment went global: this track finished No. 1 on Billboard’s year-end Global 200." },
  { type: "music", prompt: "Listen to the clip. Type the song title and artist.", pitch: "The ’90s made a comeback: this City of Angels soundtrack song landed at No. 10 on Spotify’s 2026 global year-end list." },
  { type: "music", prompt: "Listen to the clip. Type the song title and artist.", pitch: "Country took the wheel in 2026—this boots-first anthem became Spotify’s most-streamed song in the U.S." },
  { type: "music", prompt: "Listen to the clip. Type the song title and artist.", pitch: "Curveball: a little classical sparkle found its way into the 2026 mix—one tiny keyboard, very big winter energy." }
].map((question, index) => ({ ...question, points: (index + 1) * 100 }));

const winterQuestions = [
  { type: "text", prompt: "Fireworks light up cities around the world on New Year's Eve—but in which country did they originate?" },
  { type: "text", prompt: "In Japan, what noodles are traditionally eaten on New Year's Eve?" },
  { type: "text", prompt: "Which Japanese island is home to Sapporo, where students began a snow-sculpture festival in 1950?" },
  { type: "text", prompt: "In Iran and Afghanistan, families mark the winter solstice—the year's longest night—with poetry and red fruits such as pomegranates. What is this celebration called?" },
  { type: "text", prompt: "For Anchorage's Fur Rondy, teams build a tiny, ski-mounted building with room for one rider. What kind of building are they racing?" }
].map((question, index) => ({ ...question, points: (index + 1) * 100 }));

export const ROUNDS = [
  { title: "Corp Marketing meets Holiday Movies", questions: movieQuestions },
  { title: "2026 Remix", questions: musicQuestions },
  { title: "Global Winter Protocol", questions: winterQuestions },
  { title: "2026: The Year in Scroll", questions: Array.from({ length: 5 }, (_, i) => ({
    type: "text", points: (i + 1) * 100, prompt: i === 0
      ? "The internet dug out its galaxy-print selfies and aggressive filters. 2026 was the new ____?"
      : i === 1
        ? "After 53 years of waiting, which NBA team finally gave its fans a reason to plan a championship parade?"
        : i === 2
          ? "Artemis II’s record-setting lunar flyby made this NASA astronaut the first woman to travel around the Moon."
        : i === 3
          ? "Beloved national treasure Dolly Parton left this free-book program as part of her legacy. She founded it in 1995, inspired by her father’s difficulty reading."
        : i === 4
          ? "On December 10, 2026, whom did TIME name its Person of the Year?"
        : `Question ${i + 1}`
  })) }
];

export const QUESTIONS = ROUNDS.flatMap((round, roundIndex) => round.questions.map((q, questionInRound) => ({
  ...q, round: round.title, roundIndex, questionInRound
})));
