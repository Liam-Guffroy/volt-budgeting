' Starts scripts\backup.mjs without a console window (used by the "Volt
' backup" scheduled task). Waits for it, so the task shows its exit code.
Set fso = CreateObject("Scripting.FileSystemObject")
script = fso.BuildPath(fso.GetParentFolderName(WScript.ScriptFullName), "backup.mjs")
WScript.Quit CreateObject("WScript.Shell").Run("""C:\Program Files\nodejs\node.exe"" """ & script & """", 0, True)
