; Extra steps for Harx's Windows installer (electron-builder NSIS).
;
; Install: list Harx as a web browser in Windows (Settings > Apps > Default apps), so it can be chosen as the
; default. Nothing is taken over: the user decides. SHCTX is the current user, or all users when installed for
; everyone.
; Uninstall: remove those entries, and offer to delete the user's Harx data (history, bookmarks, settings and the
; downloaded AI brain). Kept by default, never touched during an update, and only deleted when the folder carries
; Harx's own marker file.

!define AURA_KEY "Software\Clients\StartMenuInternet\Harx"
!define AURA_PROGID "HarxHTML"

!macro customInstall
  WriteRegStr SHCTX "Software\Classes\${AURA_PROGID}" "" "Harx web page"
  WriteRegStr SHCTX "Software\Classes\${AURA_PROGID}" "FriendlyTypeName" "Harx web page"
  WriteRegStr SHCTX "Software\Classes\${AURA_PROGID}\Application" "ApplicationName" "Harx"
  WriteRegStr SHCTX "Software\Classes\${AURA_PROGID}\Application" "ApplicationIcon" "$INSTDIR\${APP_EXECUTABLE_FILENAME},0"
  WriteRegStr SHCTX "Software\Classes\${AURA_PROGID}\Application" "AppUserModelId" "${APP_ID}"
  WriteRegStr SHCTX "Software\Classes\${AURA_PROGID}\DefaultIcon" "" "$INSTDIR\${APP_EXECUTABLE_FILENAME},0"
  WriteRegStr SHCTX "Software\Classes\${AURA_PROGID}\shell\open\command" "" '"$INSTDIR\${APP_EXECUTABLE_FILENAME}" "%1"'

  WriteRegStr SHCTX "${AURA_KEY}" "" "Harx"
  WriteRegStr SHCTX "${AURA_KEY}\DefaultIcon" "" "$INSTDIR\${APP_EXECUTABLE_FILENAME},0"
  WriteRegStr SHCTX "${AURA_KEY}\shell\open\command" "" '"$INSTDIR\${APP_EXECUTABLE_FILENAME}"'
  WriteRegStr SHCTX "${AURA_KEY}\Capabilities" "ApplicationName" "Harx"
  WriteRegStr SHCTX "${AURA_KEY}\Capabilities" "ApplicationDescription" "A themed browser with its own AI, running on your computer."
  WriteRegStr SHCTX "${AURA_KEY}\Capabilities" "ApplicationIcon" "$INSTDIR\${APP_EXECUTABLE_FILENAME},0"
  WriteRegStr SHCTX "${AURA_KEY}\Capabilities\StartMenu" "StartMenuInternet" "Harx"
  WriteRegStr SHCTX "${AURA_KEY}\Capabilities\URLAssociations" "http" "${AURA_PROGID}"
  WriteRegStr SHCTX "${AURA_KEY}\Capabilities\URLAssociations" "https" "${AURA_PROGID}"
  WriteRegStr SHCTX "Software\RegisteredApplications" "Harx" "${AURA_KEY}\Capabilities"
  ; Tell Explorer the list of apps changed.
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, p 0, p 0)'
!macroend

!macro customUnInstall
  DeleteRegKey SHCTX "Software\Classes\${AURA_PROGID}"
  DeleteRegKey SHCTX "${AURA_KEY}"
  DeleteRegValue SHCTX "Software\RegisteredApplications" "Harx"
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, p 0, p 0)'

  ${ifNot} ${isUpdated}
    SetShellVarContext current ; the data is in the user's own AppData, also after an install for everyone
    ${if} ${FileExists} "$APPDATA\Harx\.harx-browser"
      ; Silent uninstalls (/S) keep the data.
      MessageBox MB_YESNO|MB_ICONQUESTION|MB_DEFBUTTON2 "Also delete your Harx data?$\r$\n$\r$\nThis removes your history, bookmarks, settings and the downloaded AI brain from this computer. Choose No to keep them for a later install." /SD IDNO IDNO aura_keep_data
        RMDir /r "$APPDATA\Harx"
      aura_keep_data:
    ${endIf}
    ${if} $installMode == "all"
      SetShellVarContext all
    ${endIf}
  ${endIf}
!macroend
