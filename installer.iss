[Setup]
AppName=ComplianceDesk
AppVersion=1.0
DefaultDirName={autopf}\ComplianceDesk
DefaultGroupName=ComplianceDesk
OutputBaseFilename=ComplianceDeskSetup
Compression=lzma
SolidCompression=yes

[Files]
Source: "C:\Users\user\Documents\ComplianceDesk\*"; DestDir: "{app}"; Flags: recursesubdirs ignoreversion

[Icons]
Name: "{commondesktop}\ComplianceDesk"; Filename: "{app}\run_app.bat"
Name: "{group}\ComplianceDesk"; Filename: "{app}\run_app.bat"

[Run]
Filename: "{app}\run_app.bat"; Description: "Launch ComplianceDesk"; Flags: nowait postinstall skipifsilent