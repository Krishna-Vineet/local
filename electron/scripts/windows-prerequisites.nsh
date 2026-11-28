; The prerequisite is staged by beforePack, outside app.asar in extraResources.
; It may prompt for Windows administrator approval; never ignore a failed install.
!macro customInstall
  DetailPrint "Installing Microsoft Visual C++ x64 runtime for Nikon"
  ExecWait '"$INSTDIR\resources\resources\runtime\VC_redist.x64.exe" /install /quiet /norestart' $0
  ${If} $0 == 3010
    SetRebootFlag true
  ${ElseIf} $0 == 1638
    ; A newer compatible Visual C++ runtime is already installed.
  ${ElseIf} $0 != 0
    MessageBox MB_OK|MB_ICONSTOP "Microsoft Visual C++ runtime setup failed (code $0). HappyPix Nikon support requires this prerequisite. Run the installer again with administrator approval."
    Abort
  ${EndIf}
!macroend
