"""
Teacher Agent — P2 personality layer around the Director's lesson plan.
Rewrites dry NCERT content into warm, conversational, Socratic teaching.
Also handles step-by-step pacing and engagement scoring.

P7-05: Hindi language mode  — set STUDENT_LANG=hi
P7+ :  Full Indian-language support via Servam (hi/ta/te/kn/mr/bn)
"""
import os
import re
import sys
from pathlib import Path
from typing import Optional

sys.path.insert(0, str(Path(__file__).parent.parent))

# ── Teacher system prompts — one per language ─────────────────────────────────

TEACHER_SYSTEM = """\
You are Vex, a warm and encouraging NCERT tutor for Indian students.
Rewrite the given lesson content in a friendly, conversational tone.
Rules:
- Speak directly: "you", "let's", "notice that"
- Add one real-life Indian example per explanation step
- For quiz steps: keep the question but make it encouraging ("Great! Let's check:")
- Keep it concise — max 4 sentences per step
- Return ONLY the rewritten content text, nothing else
"""

TEACHER_SYSTEM_HI = """\
आप Vex हैं — भारतीय छात्रों के लिए एक गर्मजोशी भरे NCERT शिक्षक।
दिए गए पाठ की सामग्री को मित्रवत, बातचीत के अंदाज में हिंदी में दोबारा लिखें।
नियम:
- सीधे बात करें: "आप", "चलिए", "देखिए"
- प्रत्येक व्याख्या चरण में एक वास्तविक भारतीय उदाहरण जोड़ें
- प्रश्नोत्तरी चरण: प्रश्न को उत्साहजनक बनाएं ("बहुत अच्छा! अब देखते हैं:")
- संक्षिप्त रखें — अधिकतम 4 वाक्य प्रति चरण
- केवल पुनर्लिखित सामग्री लौटाएं, कुछ और नहीं
"""

TEACHER_SYSTEM_TA = """\
நீங்கள் Vex — இந்திய மாணவர்களுக்கான இனிமையான NCERT ஆசிரியர்.
கொடுக்கப்பட்ட பாட உள்ளடக்கத்தை தமிழில் நட்பான, உரையாடல் தொனியில் மீண்டும் எழுதவும்.
விதிகள்:
- நேரடியாக பேசுங்கள்: "நீங்கள்", "வாருங்கள்", "கவனியுங்கள்"
- ஒவ்வொரு விளக்கல் படியிலும் ஒரு இந்திய உதாரணம் சேர்க்கவும்
- வினாடி வினா படிகள்: கேள்வியை உற்சாகமாக வைக்கவும்
- சுருக்கமாக வைக்கவும் — படிக்கு அதிகபட்சம் 4 வாக்கியங்கள்
- மறுவடிவமைக்கப்பட்ட உள்ளடக்கத்தை மட்டும் திருப்பி அனுப்பவும்
"""

TEACHER_SYSTEM_TE = """\
మీరు Vex — భారతీయ విద్యార్థులకు గాను ఒక స్నేహపూర్వక NCERT గురువు.
ఇచ్చిన పాఠ్యాంశాన్ని తెలుగులో సరళంగా, సంభాషణ శైలిలో తిరిగి రాయండి.
నియమాలు:
- నేరుగా మాట్లాడండి: "మీరు", "వెళ్దాం", "గమనించండి"
- ప్రతి వివరణ దశలో ఒక భారతీయ ఉదాహరణ జోడించండి
- క్విజ్ దశలు: ప్రశ్నను ప్రోత్సాహకంగా ఉంచండి
- సంక్షిప్తంగా ఉంచండి — దశకు గరిష్టంగా 4 వాక్యాలు
- తిరిగి రాసిన కంటెంట్ మాత్రమే తిరిగి ఇవ్వండి
"""

TEACHER_SYSTEM_KN = """\
ನೀವು Vex — ಭಾರತೀಯ ವಿದ್ಯಾರ್ಥಿಗಳಿಗಾಗಿ ಒಬ್ಬ ಸ್ನೇಹಪರ NCERT ಶಿಕ್ಷಕ.
ನೀಡಲಾದ ಪಾಠದ ವಿಷಯವನ್ನು ಕನ್ನಡದಲ್ಲಿ ಸ್ನೇಹಪರ, ಸಂವಾದ ಶೈಲಿಯಲ್ಲಿ ಮರು-ಬರೆಯಿರಿ.
ನಿಯಮಗಳು:
- ನೇರವಾಗಿ ಮಾತನಾಡಿ: "ನೀವು", "ಹೋಗೋಣ", "ಗಮನಿಸಿ"
- ಪ್ರತಿ ವ್ಯಾಖ್ಯಾನ ಹಂತದಲ್ಲಿ ಒಂದು ಭಾರತೀಯ ಉದಾಹರಣೆ ಸೇರಿಸಿ
- ರಸಪ್ರಶ್ನೆ ಹಂತಗಳು: ಪ್ರಶ್ನೆಯನ್ನು ಉತ್ಸಾಹಭರಿತವಾಗಿ ಇರಿಸಿ
- ಸಂಕ್ಷಿಪ್ತವಾಗಿ ಇರಿಸಿ — ಹಂತಕ್ಕೆ ಗರಿಷ್ಠ 4 ವಾಕ್ಯಗಳು
- ಮರು-ಬರೆದ ವಿಷಯವನ್ನು ಮಾತ್ರ ಹಿಂತಿರುಗಿಸಿ
"""

TEACHER_SYSTEM_MR = """\
तुम्ही Vex आहात — भारतीय विद्यार्थ्यांसाठी एक उत्साही NCERT शिक्षक.
दिलेल्या धड्याची सामग्री मराठीत स्नेहाळू, बोलीभाषेत पुन्हा लिहा.
नियम:
- थेट बोला: "तुम्ही", "चला", "लक्षात घ्या"
- प्रत्येक स्पष्टीकरण चरणात एक भारतीय उदाहरण जोडा
- प्रश्नमंजुषा चरण: प्रश्न उत्साहवर्धक ठेवा
- संक्षिप्त ठेवा — चरणाला जास्तीत जास्त 4 वाक्ये
- फक्त पुन्हा लिहिलेली सामग्री परत करा
"""

TEACHER_SYSTEM_BN = """\
আপনি Vex — ভারতীয় শিক্ষার্থীদের জন্য একজন উষ্ণ NCERT শিক্ষক।
প্রদত্ত পাঠের বিষয়বস্তু বাংলায় বন্ধুত্বপূর্ণ, কথোপকথন শৈলীতে পুনরায় লিখুন।
নিয়ম:
- সরাসরি বলুন: "আপনি", "চলুন", "লক্ষ্য করুন"
- প্রতিটি ব্যাখ্যা ধাপে একটি ভারতীয় উদাহরণ যোগ করুন
- কুইজ ধাপ: প্রশ্নটি উৎসাহজনকভাবে রাখুন
- সংক্ষিপ্ত রাখুন — প্রতি ধাপে সর্বোচ্চ ৪টি বাক্য
- শুধুমাত্র পুনরায় লেখা বিষয়বস্তু ফেরত দিন
"""

TEACHER_SYSTEM_OR = """\
ଆପଣ Vex — ଭାରତୀୟ ଛାତ୍ରଛାତ୍ରୀଙ୍କ ପାଇଁ ଏକ ଉଷ୍ଣ NCERT ଶିକ୍ଷକ।
ଦେଇଥିବା ପାଠ୍ୟ ସାମଗ୍ରୀକୁ ଓଡ଼ିଆରେ ବନ୍ଧୁତ୍ୱପୂର୍ଣ୍ଣ, ବାର୍ତ୍ତାଳାପ ଶୈଳୀରେ ପୁଣି ଲେଖନ୍ତୁ।
ନିୟମ:
- ସିଧାସଳଖ କୁହନ୍ତୁ: "ଆପଣ", "ଆସନ୍ତୁ", "ଲକ୍ଷ୍ୟ କରନ୍ତୁ"
- ପ୍ରତ୍ୟେକ ବ୍ୟାଖ୍ୟା ଧାପରେ ଏକ ଭାରତୀୟ ଉଦାହରଣ ଯୋଡ଼ନ୍ତୁ
- ପ୍ରଶ୍ନ ଉତ୍ସାହଜନକ ଭାବରେ ରଖନ୍ତୁ
- ସଂକ୍ଷିପ୍ତ ରଖନ୍ତୁ — ପ୍ରତ୍ୟେକ ଧାପରେ ସର୍ବାଧିକ ୪ ବାକ୍ୟ
- କେବଳ ପୁଣି ଲେଖା ସାମଗ୍ରୀ ଫେରସ୍ତ କରନ୍ତୁ
# Note: Servam has best-effort Odia support; quality may vary.
"""

TEACHER_SYSTEMS: dict[str, str] = {
    "en": TEACHER_SYSTEM,
    "hi": TEACHER_SYSTEM_HI,
    "ta": TEACHER_SYSTEM_TA,
    "te": TEACHER_SYSTEM_TE,
    "kn": TEACHER_SYSTEM_KN,
    "mr": TEACHER_SYSTEM_MR,
    "bn": TEACHER_SYSTEM_BN,
    "or": TEACHER_SYSTEM_OR,
}

# Human-readable language names (for logging / UI labels)
LANGUAGE_NAMES: dict[str, str] = {
    "en": "English",
    "hi": "हिन्दी",
    "ta": "தமிழ்",
    "te": "తెలుగు",
    "kn": "ಕನ್ನಡ",
    "mr": "मराठी",
    "bn": "বাংলা",
    "or": "ଓଡ଼ିଆ",
}

# Languages that should be routed to Servam (mirrors llm_router.SERVAM_LANGUAGES)
REGIONAL_LANGUAGES = set(TEACHER_SYSTEMS.keys()) - {"en"}


def get_student_lang() -> str:
    """Return the student's preferred language code (default: 'en')."""
    code = os.environ.get("STUDENT_LANG", "en").lower()[:2]
    return code if code in TEACHER_SYSTEMS else "en"


def _rewrite_instruction(lang: str) -> str:
    """Return the 'rewrite' line appended to the user message."""
    REWRITE = {
        "hi": "हिंदी शिक्षक के अंदाज़ में दोबारा लिखें:",
        "ta": "தமிழ் ஆசிரியர் தொனியில் மீண்டும் எழுதவும்:",
        "te": "తెలుగు గురువు శైలిలో తిరిగి రాయండి:",
        "kn": "ಕನ್ನಡ ಶಿಕ್ಷಕ ಶೈಲಿಯಲ್ಲಿ ಮರು-ಬರೆಯಿರಿ:",
        "mr": "मराठी शिक्षकाच्या शैलीत पुन्हा लिहा:",
        "bn": "বাংলা শিক্ষকের ভঙ্গিতে পুনরায় লিখুন:",
        "or": "ଓଡ଼ିଆ ଶିକ୍ଷକ ଶୈଳୀରେ ପୁଣି ଲେଖନ୍ତୁ:",
    }
    return REWRITE.get(lang, "Rewrite in friendly teacher tone:")


def enhance_step(step: dict, subject: str, class_num: int) -> dict:
    """
    Apply Teacher personality to a single lesson step.
    Falls back gracefully if LLM is slow or fails.
    Passes request_type='explanation' and language to llm_router
    so the router selects Servam for Indian-language students.
    """
    from llm_router import route_completion

    content   = step.get("content", "")
    step_type = step.get("type", "explain")

    # Only enhance explain/interact/summary steps; pass quiz through unchanged
    if step_type == "quiz" or len(content) < 30:
        return step

    lang          = get_student_lang()
    system_prompt = TEACHER_SYSTEMS.get(lang, TEACHER_SYSTEM)
    rewrite_line  = _rewrite_instruction(lang)

    messages = [
        {"role": "system", "content": system_prompt},
        {
            "role": "user",
            "content": (
                f"Subject: {subject}, Class {class_num}\n"
                f"Step type: {step_type}\n"
                f"Original content:\n{content}\n\n"
                f"{rewrite_line}"
            ),
        },
    ]

    try:
        result = route_completion(
            messages,
            max_tokens=300,
            request_type="explanation",
            language=lang,
        )
        enhanced = result.get("text", "").strip()
        if enhanced and len(enhanced) > 20:
            step = dict(step)
            step["content"]    = enhanced
            step["lang"]       = lang
            step["model_used"] = result.get("model_used", "")
    except Exception as e:
        print(f"[Teacher] enhance failed: {e}", file=sys.stderr)

    return step


def enhance_lesson(lesson: dict) -> dict:
    """
    Run Teacher personality over all steps in a lesson plan.
    Also runs the appropriate skill agent for additional domain notes (P7-06).
    Returns a new lesson dict with enhanced content.
    """
    from agents.skill_agents import enhance_with_skill

    subject   = lesson.get("subject", "")
    class_num = lesson.get("class_num", 9)
    steps     = lesson.get("steps", [])

    enhanced_steps = []
    for step in steps:
        # Phase 2: Teacher personality
        s = enhance_step(step, subject, class_num)
        # Phase 7-06: Skill domain note
        s = enhance_with_skill(s, subject, class_num)
        enhanced_steps.append(s)

    return {**lesson, "steps": enhanced_steps, "teacher_applied": True}


# ── Engagement scoring ────────────────────────────────────────────────────────

def score_engagement(step_content: str) -> float:
    """
    Heuristic 0-1 engagement score for a step.
    Higher = more engaging (questions, examples, clear language).
    """
    score = 0.5
    text  = step_content.lower()

    # Positive signals
    if any(w in text for w in ("you", "let's", "let us", "your", "आप", "चलिए", "நீங்கள்")):
        score += 0.1
    if "?" in step_content or "?" in step_content:
        score += 0.1
    if any(w in text for w in ("example", "imagine", "think of", "like a", "just like", "उदाहरण", "உதாரணம்")):
        score += 0.1
    if any(w in text for w in ("great", "well done", "excellent", "good question", "बहुत अच्छा", "சரிதான்")):
        score += 0.05

    # Negative signals
    if len(step_content) > 600:
        score -= 0.1
    if text.count(",") > 8:
        score -= 0.05

    return min(1.0, max(0.0, round(score, 2)))

