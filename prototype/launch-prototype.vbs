' Launcher for the original clickable prototype (port 3100). The real system uses scripts\start-groceryy.ps1.
' - If the app is already running, it just opens it in the browser.
' - Otherwise it rebuilds the app (only if the code changed since the last build),
'   starts it hidden in the background on port 3100, waits until it is ready,
'   then opens it.
Option Explicit

Const PORT = 3100
Dim shell, fso, root, webDir, url
Set shell = CreateObject("WScript.Shell")
Set fso = CreateObject("Scripting.FileSystemObject")
root = fso.GetParentFolderName(WScript.ScriptFullName)
webDir = root   ' this script lives in the prototype folder
url = "http://localhost:" & PORT

Function AppIsUp()
    Dim http
    AppIsUp = False
    On Error Resume Next
    Set http = CreateObject("MSXML2.ServerXMLHTTP.6.0")
    http.setTimeouts 1000, 1000, 3000, 10000
    http.open "GET", "http://127.0.0.1:" & PORT & "/", False
    http.send
    If Err.Number = 0 Then
        If http.status = 200 Then AppIsUp = True
    End If
    Err.Clear
    On Error GoTo 0
End Function

' Newest modification time of any file under a folder.
Function NewestIn(folder, ByVal newest)
    Dim f, sub_
    For Each f In folder.Files
        If f.DateLastModified > newest Then newest = f.DateLastModified
    Next
    For Each sub_ In folder.SubFolders
        newest = NewestIn(sub_, newest)
    Next
    NewestIn = newest
End Function

Function NeedsBuild()
    Dim buildId, builtAt, newest, name
    buildId = fso.BuildPath(webDir, ".next\BUILD_ID")
    If Not fso.FileExists(buildId) Then
        NeedsBuild = True
        Exit Function
    End If
    builtAt = fso.GetFile(buildId).DateLastModified
    newest = NewestIn(fso.GetFolder(fso.BuildPath(webDir, "src")), CDate("2000-01-01"))
    For Each name In Array("package.json", "next.config.ts", ".env.local")
        If fso.FileExists(fso.BuildPath(webDir, name)) Then
            If fso.GetFile(fso.BuildPath(webDir, name)).DateLastModified > newest Then
                newest = fso.GetFile(fso.BuildPath(webDir, name)).DateLastModified
            End If
        End If
    Next
    NeedsBuild = (newest > builtAt)
End Function

' 1. Already running? Just open it.
If AppIsUp() Then
    shell.Run url
    WScript.Quit 0
End If

shell.CurrentDirectory = webDir
If Not fso.FolderExists(fso.BuildPath(webDir, "data")) Then fso.CreateFolder fso.BuildPath(webDir, "data")

' 2. Rebuild if needed (visible window so you can see progress; only after code changes).
If NeedsBuild() Then
    If shell.Run("cmd /c title Groceryy - updating app, please wait && npm run build", 1, True) <> 0 Then
        MsgBox "Groceryy could not be built." & vbCrLf & _
               "Open a terminal in the 'web' folder and run: npm run build", vbCritical, "Groceryy"
        WScript.Quit 1
    End If
End If

' 3. Start the server hidden (window style 0) and don't wait for it.
'    (Runs Next.js directly instead of "npm run app": same thing, starts faster.)
shell.Run "cmd /c node node_modules\next\dist\bin\next start -p " & PORT & " > ""data\server.log"" 2>&1", 0, False

' 4. Wait up to 2 minutes for it to answer, then open the browser.
Dim i
For i = 1 To 240
    If AppIsUp() Then
        shell.Run url
        WScript.Quit 0
    End If
    WScript.Sleep 500
Next
MsgBox "Groceryy did not start within 2 minutes." & vbCrLf & _
       "See web\data\server.log for details.", vbCritical, "Groceryy"
WScript.Quit 1
