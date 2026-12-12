; Custom NSIS script for IRIS Browser installer
; This file is included by electron-builder
; Note: PRODUCT_NAME, PRODUCT_FILENAME, etc. are already defined by electron-builder

; Welcome page customization
!define MUI_WELCOMEPAGE_TITLE "Welcome to the ${PRODUCT_NAME} Setup Wizard"
!define MUI_WELCOMEPAGE_TEXT "The Setup Wizard will install ${PRODUCT_NAME} on your computer.$\r$\n$\r$\nClick 'Next' to continue or 'Cancel' to exit the Setup Wizard."

; Directory page customization
!define MUI_DIRECTORYPAGE_TEXT_TOP "Select the folder where you want ${PRODUCT_NAME} to be installed."
!define MUI_DIRECTORYPAGE_TEXT_DESTINATION "Installation Folder"

; Finish page customization
!define MUI_FINISHPAGE_TITLE "Completing the ${PRODUCT_NAME} Setup Wizard"
!define MUI_FINISHPAGE_TEXT "${PRODUCT_NAME} has been installed on your computer.$\r$\n$\r$\nClick 'Finish' to close the Setup Wizard."

; Progress page colors (burgundy background, white text)
!define MUI_INSTFILESPAGE_COLORS "FFFFFF 4A0E1A"
