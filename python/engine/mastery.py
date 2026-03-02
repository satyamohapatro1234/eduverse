"""
Mastery Tracker — Bayesian Knowledge Tracing for student progress.
Estimates the probability that a student has mastered a skill
based on correct/incorrect quiz responses.

Phase 2 implementation: simple running average.
Phase 5 will upgrade to full BKT with em-fit parameters.
"""

from typing import Optional

# Default BKT parameters (from literature on NCERT-level topics)
P_INIT    = 0.20   # P(learned) prior
P_LEARN   = 0.10   # P(learn) per attempt
P_SLIP    = 0.10   # P(get wrong | learned)
P_GUESS   = 0.25   # P(get right | not learned)


def update_mastery(
    current_mastery: float,
    is_correct: bool,
    p_init:  float = P_INIT,
    p_learn: float = P_LEARN,
    p_slip:  float = P_SLIP,
    p_guess: float = P_GUESS,
) -> float:
    """
    Update mastery probability using a step of Bayesian Knowledge Tracing.

    Args:
        current_mastery: Current P(mastered), range [0.0, 1.0]
        is_correct:      Whether the student answered correctly

    Returns:
        Updated P(mastered), clamped to [0.0, 1.0]
    """
    p = current_mastery

    # Bayes update based on observation
    if is_correct:
        # P(L|correct) = P(correct|L) * P(L) / P(correct)
        p_correct = p * (1 - p_slip) + (1 - p) * p_guess
        p = (p * (1 - p_slip)) / max(p_correct, 1e-9)
    else:
        # P(L|wrong) = P(wrong|L) * P(L) / P(wrong)
        p_wrong = p * p_slip + (1 - p) * (1 - p_guess)
        p = (p * p_slip) / max(p_wrong, 1e-9)

    # Apply learning transition
    p = p + (1 - p) * p_learn

    return max(0.0, min(1.0, round(p, 4)))


def mastery_label(score: float) -> str:
    """Return a human-readable label for a mastery score."""
    if score >= 0.90:
        return "Mastered"
    elif score >= 0.70:
        return "Proficient"
    elif score >= 0.50:
        return "Developing"
    elif score >= 0.25:
        return "Beginner"
    else:
        return "Not started"


def mastery_color(score: float) -> str:
    """Return a hex colour for the mastery score."""
    if score >= 0.90:
        return "#22D3A0"   # mint green
    elif score >= 0.70:
        return "#6C63FF"   # indigo
    elif score >= 0.50:
        return "#00D9FF"   # cyan
    elif score >= 0.25:
        return "#FFAA00"   # amber
    else:
        return "#404060"   # muted


if __name__ == "__main__":
    # Simulate 10 correct answers starting from scratch
    m = 0.0
    for i in range(10):
        m = update_mastery(m, is_correct=True)
        print(f"After correct answer {i+1}: {m:.3f} ({mastery_label(m)})")
