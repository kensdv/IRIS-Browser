; Custom NSIS script for IRIS Browser installer.
; Wired through the "include" option in package.json (build.nsis.include).
; All defines are guarded so this file is safe even if included more than once
; or after electron-builder has already set some MUI values.

; Fall back to the product name if electron-builder did not define it yet.
!ifndef PRODUCT_NAME
  !define PRODUCT_NAME "IRIS Browser"
!endif

; Welcome page customization.
!ifndef MUI_WELCOMEPAGE_TITLE
  !define MUI_WELCOMEPAGE_TITLE "Welcome to the ${PRODUCT_NAME} Setup Wizard"
!endif
!ifndef MUI_WELCOMEPAGE_TEXT
  !define MUI_WELCOMEPAGE_TEXT "This wizard will install ${PRODUCT_NAME} on your computer.$\r$\n$\r$\nReview the disclaimer on the next page, then click 'Next' to continue or 'Cancel' to exit."
!endif

; Directory page customization.
!ifndef MUI_DIRECTORYPAGE_TEXT_TOP
  !define MUI_DIRECTORYPAGE_TEXT_TOP "Choose the folder where ${PRODUCT_NAME} should be installed."
!endif

; Finish page customization (launch after install is handled by runAfterFinish).
!ifndef MUI_FINISHPAGE_TITLE
  !define MUI_FINISHPAGE_TITLE "Completing the ${PRODUCT_NAME} Setup Wizard"
!endif
!ifndef MUI_FINISHPAGE_TEXT
  !define MUI_FINISHPAGE_TEXT "${PRODUCT_NAME} has been installed on your computer.$\r$\n$\r$\nClick 'Finish' to close the Setup Wizard."
!endif

; Progress page colors (deep teal background, white text).
!ifndef MUI_INSTFILESPAGE_COLORS
  !define MUI_INSTFILESPAGE_COLORS "FFFFFF 0E1C22"
!endif
