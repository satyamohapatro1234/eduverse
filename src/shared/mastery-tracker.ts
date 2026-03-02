/**
 * mastery-tracker.ts — Phase 5 (P5-02)
 * Bayesian Knowledge Tracing (BKT) implementation.
 * Updates P(mastery) based on correct/incorrect responses.
 *
 * Standard BKT parameters (Wilson et al., 2016 calibrated for NCERT):
 *   P_INIT    = 0.1   prior probability student already knows concept
 *   P_TRANSIT = 0.3   probability of learning on each opportunity
 *   P_GUESS   = 0.2   probability of correct despite no mastery
 *   P_SLIP    = 0.1   probability of error despite mastery
 */

export const BKT_PARAMS = {
  P_INIT:    0.1,   // prior P(L_0)
  P_TRANSIT: 0.3,   // P(T)
  P_GUESS:   0.2,   // P(G)
  P_SLIP:    0.1,   // P(S)
}

/**
 * Update P(mastery) using one observation (correct or incorrect).
 * Returns new posterior probability of mastery.
 *
 * P(L_n | obs) = P(L_n-1) * P(obs | mastery) / P(obs)
 * then:
 * P(L_{n+1}) = P(L_n | obs) + (1 - P(L_n | obs)) * P_TRANSIT
 */
export function updateMastery(
  pMastery: number,
  isCorrect: boolean,
  params = BKT_PARAMS,
): number {
  const { P_TRANSIT, P_GUESS, P_SLIP } = params

  // Likelihood of the observation given mastery / no mastery
  const pCorrectGivenMastery   = 1 - P_SLIP
  const pCorrectGivenNoMastery = P_GUESS

  const pObs = isCorrect
    ? pMastery * pCorrectGivenMastery + (1 - pMastery) * pCorrectGivenNoMastery
    : pMastery * P_SLIP               + (1 - pMastery) * (1 - P_GUESS)

  // Posterior
  const pObsGivenMastery = isCorrect ? pCorrectGivenMastery : P_SLIP
  const posterior = (pMastery * pObsGivenMastery) / Math.max(pObs, 1e-9)

  // Transition: student may have learned regardless
  const updated = posterior + (1 - posterior) * P_TRANSIT

  // Clamp to [0, 1]
  return Math.max(0, Math.min(1, updated))
}

/**
 * Get mastery label for display.
 */
export function getMasteryLabel(score: number): string {
  if (score >= 0.9) return 'Mastered'
  if (score >= 0.7) return 'Proficient'
  if (score >= 0.5) return 'Developing'
  if (score >= 0.3) return 'Beginner'
  return 'Not Started'
}

/**
 * Get mastery color for UI.
 */
export function getMasteryColor(score: number): string {
  if (score >= 0.9) return '#00E080'   // vivid green
  if (score >= 0.7) return '#60C860'   // green
  if (score >= 0.5) return '#00D9FF'   // cyan (brand)
  if (score >= 0.3) return '#FFB830'   // amber
  return '#8080A8'                     // muted
}

/**
 * Compute overall subject mastery from array of chapter scores.
 * Weighted average (later chapters weighted more → harder content).
 */
export function computeSubjectMastery(chapterScores: number[]): number {
  if (chapterScores.length === 0) return 0
  let weightedSum = 0
  let totalWeight = 0
  chapterScores.forEach((score, i) => {
    const weight = i + 1   // later chapters count more
    weightedSum += score * weight
    totalWeight += weight
  })
  return weightedSum / totalWeight
}

/**
 * Identify weak chapters (mastery < 0.5).
 */
export function getWeakChapters(
  chapterScores: { chapterIndex: number; masteryScore: number; subject?: string }[]
): typeof chapterScores {
  return chapterScores.filter((c) => c.masteryScore < 0.5)
}
