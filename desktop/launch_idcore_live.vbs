Option Explicit

Dim shell, fso, liveUrl, browser, candidates, candidate
Set shell = CreateObject("WScript.Shell")
Set fso = CreateObject("Scripting.FileSystemObject")

liveUrl = "https://idcore.178.238.227.229.sslip.io"
browser = ""
candidates = Array( _
    shell.ExpandEnvironmentStrings("%ProgramFiles(x86)%") & "\Microsoft\Edge\Application\msedge.exe", _
    shell.ExpandEnvironmentStrings("%ProgramFiles%") & "\Microsoft\Edge\Application\msedge.exe", _
    shell.ExpandEnvironmentStrings("%LocalAppData%") & "\Microsoft\Edge\Application\msedge.exe", _
    shell.ExpandEnvironmentStrings("%ProgramFiles%") & "\Google\Chrome\Application\chrome.exe", _
    shell.ExpandEnvironmentStrings("%ProgramFiles(x86)%") & "\Google\Chrome\Application\chrome.exe", _
    shell.ExpandEnvironmentStrings("%LocalAppData%") & "\Google\Chrome\Application\chrome.exe" _
)

For Each candidate In candidates
    If fso.FileExists(candidate) Then
        browser = candidate
        Exit For
    End If
Next

If browser <> "" Then
    shell.Run """" & browser & """ --app=" & liveUrl & " --start-maximized", 1, False
Else
    shell.Run liveUrl, 1, False
End If
