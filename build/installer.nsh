; EduVex — P8-25 Custom NSIS Installer Script
; Shown during Windows .exe installation

; ── Welcome page ─────────────────────────────────────────────────────────────
!define MUI_WELCOMEPAGE_TITLE "Welcome to EduVex AI Tutor"
!define MUI_WELCOMEPAGE_TEXT "EduVex brings personalised NCERT tutoring to your desktop.$\r$\n$\r$\nThis installer will:$\r$\n$\r$\n  • Install EduVex ${VERSION}$\r$\n  • Set up shortcuts on your Desktop and Start Menu$\r$\n$\r$\nNote: Python 3.11+ and Ollama must be installed separately for full offline AI features. Visit eduvex.app/setup for a one-click guide.$\r$\n$\r$\nClick Next to continue."

; ── Finish page ───────────────────────────────────────────────────────────────
!define MUI_FINISHPAGE_TITLE "EduVex is ready!"
!define MUI_FINISHPAGE_TEXT "EduVex has been installed successfully.$\r$\n$\r$\nTo enjoy full offline AI features:$\r$\n  1. Install Ollama from https://ollama.com$\r$\n  2. Run: ollama pull phi3:mini$\r$\n  3. Launch EduVex$\r$\n$\r$\nHappy learning! 🎓"
!define MUI_FINISHPAGE_LINK "Open EduVex setup guide"
!define MUI_FINISHPAGE_LINK_LOCATION "https://eduvex.app/setup"

; ── Custom page: NCERT disclaimer ────────────────────────────────────────────
Function ShowNCERTNote
  MessageBox MB_OK|MB_ICONINFORMATION \
    "NCERT Content Notice$\r$\n$\r$\nEduVex downloads NCERT textbook PDFs from ncert.nic.in for educational use. These PDFs are freely available from the official NCERT website and are used solely for non-commercial educational purposes.$\r$\n$\r$\nAll NCERT content remains the property of the National Council of Educational Research and Training, Government of India."
FunctionEnd