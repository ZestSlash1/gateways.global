' Starts the mailbox checker hidden, logging to data\checker.log.
' To start it at sign-in, put a shortcut to this file in shell:startup.
Set fso = CreateObject("Scripting.FileSystemObject")
Set shell = CreateObject("WScript.Shell")
dir = fso.GetParentFolderName(WScript.ScriptFullName)
If Not fso.FolderExists(dir & "\data") Then fso.CreateFolder(dir & "\data")
shell.CurrentDirectory = dir
shell.Run "cmd /c node checker.mjs >> data\checker.log 2>&1", 0, False
