Set shell = CreateObject("WScript.Shell")
projectRoot = CreateObject("Scripting.FileSystemObject").GetParentFolderName(WScript.ScriptFullName)
projectRoot = CreateObject("Scripting.FileSystemObject").GetParentFolderName(projectRoot)
pythonExe = projectRoot & "\.venv\Scripts\python.exe"
launcher = projectRoot & "\desktop\launcher.py"

shell.CurrentDirectory = projectRoot
shell.Run """" & pythonExe & """ """ & launcher & """", 0, False
