; Instalador do Escritório dos agentes (Inno Setup 6). Gerado pelo build.ps1, que passa /DVersao=x.y.z.
#ifndef Versao
  #define Versao "0.0.0"
#endif

[Setup]
AppId={{F03228B3-4391-4FCD-B01C-60C9F6574AA5}
AppName=Escritório dos agentes
AppVersion={#Versao}
AppVerName=Escritório dos agentes {#Versao}
AppPublisher=Vinícius
DefaultDirName={localappdata}\Programs\EscritorioAgentes
DisableDirPage=yes
DisableProgramGroupPage=yes
DisableReadyPage=yes
PrivilegesRequired=lowest
OutputDir=..\dist
OutputBaseFilename=EscritorioAgentes-Setup-{#Versao}
SetupIconFile=..\programa\escritorio.ico
UninstallDisplayIcon={app}\Escritorio.exe
UninstallDisplayName=Escritório dos agentes
Compression=lzma2/ultra64
SolidCompression=yes
WizardStyle=modern
CloseApplications=no

[Languages]
Name: "pt"; MessagesFile: "compiler:Languages\BrazilianPortuguese.isl"

[Tasks]
Name: "atalho"; Description: "Criar atalho na área de trabalho"
Name: "iniciar"; Description: "Ligar junto com o Windows (fica no canto, perto do relógio)"
Name: "hook"; Description: "Ligar os avisos instantâneos do Claude Code (recomendado)"

[Files]
Source: "..\build\Escritorio.exe"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\build\EscritorioNode.exe"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\build\escritorio.ico"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\build\LICENCA-NODE.txt"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\build\app\*"; DestDir: "{app}\app"; Flags: ignoreversion recursesubdirs createallsubdirs

[InstallDelete]
Type: filesandordirs; Name: "{app}\app"

[Icons]
Name: "{userprograms}\Escritório dos agentes"; Filename: "{app}\Escritorio.exe"; IconFilename: "{app}\escritorio.ico"
Name: "{userdesktop}\Escritório dos agentes"; Filename: "{app}\Escritorio.exe"; IconFilename: "{app}\escritorio.ico"; Tasks: atalho

[Registry]
Root: HKCU; Subkey: "Software\Microsoft\Windows\CurrentVersion\Run"; ValueType: string; ValueName: "EscritorioAgentes"; ValueData: """{app}\Escritorio.exe"" --oculto"; Flags: uninsdeletevalue; Tasks: iniciar

[Run]
Filename: "{app}\EscritorioNode.exe"; Parameters: """{app}\app\instalar.mjs"" --porta 3377"; Flags: runhidden; Tasks: hook; StatusMsg: "Ligando os avisos do Claude Code..."
Filename: "{app}\Escritorio.exe"; Description: "Abrir o escritório agora"; Flags: postinstall nowait skipifsilent

[UninstallRun]
Filename: "{cmd}"; Parameters: "/c taskkill /f /im Escritorio.exe & taskkill /f /im EscritorioNode.exe"; Flags: runhidden; RunOnceId: "Parar"
Filename: "{app}\EscritorioNode.exe"; Parameters: """{app}\app\instalar.mjs"" --remover"; Flags: runhidden; RunOnceId: "TirarHook"

[UninstallDelete]
Type: filesandordirs; Name: "{localappdata}\EscritorioAgentes"

[Code]
function PrepareToInstall(var NeedsRestart: Boolean): String;
var
  Codigo: Integer;
begin
  { Fecha a versão que estiver rodando para poder trocar os arquivos. }
  Exec(ExpandConstant('{cmd}'), '/c taskkill /f /im Escritorio.exe & taskkill /f /im EscritorioNode.exe', '', SW_HIDE, ewWaitUntilTerminated, Codigo);
  Sleep(800);
  Result := '';
end;
