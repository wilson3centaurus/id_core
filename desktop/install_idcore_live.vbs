Option Explicit

Dim shell, fso, sourceDir, installDir, sourceLauncher, installedLauncher
Dim desktopDir, startMenuDir, shortcut

Set shell = CreateObject("WScript.Shell")
Set fso = CreateObject("Scripting.FileSystemObject")

sourceDir = fso.GetParentFolderName(WScript.ScriptFullName)
sourceLauncher = fso.BuildPath(sourceDir, "IDCore Live.vbs")
installDir = shell.ExpandEnvironmentStrings("%LocalAppData%") & "\IDCore Studio"
installedLauncher = fso.BuildPath(installDir, "IDCore Live.vbs")

If Not fso.FileExists(sourceLauncher) Then
    MsgBox "IDCore Live.vbs must be in the same folder as this installer.", 16, "IDCore Studio"
    WScript.Quit 1
End If

If Not fso.FolderExists(installDir) Then
    fso.CreateFolder installDir
End If
fso.CopyFile sourceLauncher, installedLauncher, True

desktopDir = shell.SpecialFolders("Desktop")
startMenuDir = shell.SpecialFolders("Programs")

Set shortcut = shell.CreateShortcut(fso.BuildPath(desktopDir, "IDCore Studio Live.lnk"))
shortcut.TargetPath = shell.ExpandEnvironmentStrings("%SystemRoot%") & "\System32\wscript.exe"
shortcut.Arguments = """" & installedLauncher & """"
shortcut.WorkingDirectory = installDir
shortcut.Description = "Open the shared IDCore Studio workspace"
shortcut.Save

Set shortcut = shell.CreateShortcut(fso.BuildPath(startMenuDir, "IDCore Studio Live.lnk"))
shortcut.TargetPath = shell.ExpandEnvironmentStrings("%SystemRoot%") & "\System32\wscript.exe"
shortcut.Arguments = """" & installedLauncher & """"
shortcut.WorkingDirectory = installDir
shortcut.Description = "Open the shared IDCore Studio workspace"
shortcut.Save

MsgBox "IDCore Studio Live is installed on the Desktop and Start Menu.", 64, "IDCore Studio"
