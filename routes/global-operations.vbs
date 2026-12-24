' global-operations.vbs
' Usage: cscript //Nologo global-operations.vbs <YYMMDD>

Option Explicit
On Error Resume Next

Dim conn, rs, fso, file, WshShell, DocumentsPath, CIQMSPath
Dim dsn, uid, pwd, selectedDate, activeRows, historyRows, rowsJson, queryError

If WScript.Arguments.Count < 1 Then
  WScript.StdOut.Write "{""success"":false,""error"":""A date argument is required.""}"
  WScript.Quit 1
End If

selectedDate = Trim(CStr(WScript.Arguments(0)))
If Not IsValidDateArg(selectedDate) Then
  WScript.StdOut.Write "{""success"":false,""error"":""Invalid date. Expected YYMMDD.""}"
  WScript.Quit 1
End If

Set fso = CreateObject("Scripting.FileSystemObject")
Set WshShell = CreateObject("WScript.Shell")

dsn = Trim(WshShell.ExpandEnvironmentStrings("%CIQMS_GLOBAL_DSN%"))
uid = Trim(WshShell.ExpandEnvironmentStrings("%CIQMS_GLOBAL_UID%"))
pwd = Trim(WshShell.ExpandEnvironmentStrings("%CIQMS_GLOBAL_PWD%"))

If IsMissingEnvValue(dsn, "CIQMS_GLOBAL_DSN") Or _
   IsMissingEnvValue(uid, "CIQMS_GLOBAL_UID") Or _
   IsMissingEnvValue(pwd, "CIQMS_GLOBAL_PWD") Then

  DocumentsPath = WshShell.SpecialFolders("MyDocuments")
  CIQMSPath = DocumentsPath & "\CIQMS"
  If UCase(WshShell.ExpandEnvironmentStrings("%COMPUTERNAME%")) = "QUALITY-MGR" Then
    CIQMSPath = DocumentsPath & "\CIQMS1"
  End If

  Dim envPath
  envPath = CIQMSPath & "\.env"
  Set file = fso.OpenTextFile(envPath, 1)

  If Err.Number <> 0 Then
    Err.Clear
    envPath = fso.GetParentFolderName(CIQMSPath) & "\.env"
    Set file = fso.OpenTextFile(envPath, 1)
  End If

  If Err.Number <> 0 Then
    WScript.StdOut.Write "{""success"":false,""error"":""Unable to read .env for GLOBAL credentials.""}"
    WScript.Quit 1
  End If

  dsn = ""
  uid = ""
  pwd = ""

  Do While Not file.AtEndOfStream
    Dim line
    line = Trim(file.ReadLine)
    If Left(line, 11) = "GLOBAL_DSN=" Then
      dsn = Mid(line, 12)
    ElseIf Left(line, 11) = "GLOBAL_UID=" Then
      uid = Mid(line, 12)
    ElseIf Left(line, 11) = "GLOBAL_PWD=" Then
      pwd = Mid(line, 12)
    End If
  Loop
  file.Close
End If

If dsn = "" Or uid = "" Or pwd = "" Then
  WScript.StdOut.Write "{""success"":false,""error"":""GLOBAL credentials are missing.""}"
  WScript.Quit 1
End If

Set conn = CreateObject("ADODB.Connection")
Set rs = CreateObject("ADODB.Recordset")

conn.ConnectionTimeout = 30
conn.CommandTimeout = 180
conn.Open "DSN=" & dsn & ";UID=" & uid & ";PWD=" & pwd

If Err.Number <> 0 Then
  WScript.StdOut.Write "{""success"":false,""error"":""Connection failed: " & EscapeJSON(Err.Description) & """}"
  WScript.Quit 1
End If
On Error GoTo 0

activeRows = QueryTableRows("JOB_OPERATIONS", "JOB_DETAIL", selectedDate)
If queryError <> "" Then
  WScript.StdOut.Write "{""success"":false,""error"":""Query failed: " & EscapeJSON(queryError) & """}"
  Cleanup rs, conn
  WScript.Quit 1
End If
rs.Close

historyRows = QueryTableRows("JOB_HIST_OPS", "JOB_HIST_DTL", selectedDate)
If queryError <> "" Then
  WScript.StdOut.Write "{""success"":false,""error"":""Query failed: " & EscapeJSON(queryError) & """}"
  Cleanup rs, conn
  WScript.Quit 1
End If
rs.Close

rowsJson = "["
If Len(activeRows) > 2 Then
  rowsJson = rowsJson & Mid(activeRows, 2, Len(activeRows) - 2)
End If
If Len(historyRows) > 2 Then
  If Len(rowsJson) > 1 Then rowsJson = rowsJson & ","
  rowsJson = rowsJson & Mid(historyRows, 2, Len(historyRows) - 2)
End If
rowsJson = rowsJson & "]"

WScript.StdOut.Write "{""success"":true,""rows"":" & rowsJson & "}"
Cleanup rs, conn

Function QueryTableRows(tableName, detailTableName, dateValue)
  Dim query
  query = _
    "SELECT '" & tableName & "' AS SOURCE_TABLE, " & _
    "  jo.JOB, jo.SUFFIX, jo.SEQ, jo.OPERATION, jo.DESCRIPTION, " & _
    "  jo.PART, jo.ROUTER, jo.DATE_COMPLETED, jo.UNITS_OPEN, " & _
    "  jo.UNITS_COMPLETE, jo.UNITS_SCRAP, jo.LMO, jo.TASK_SIGNOFF_BY, " & _
    "  jd.EMPLOYEE, jd.LAST_CHG_BY AS DETAIL_LAST_CHG_BY " & _
    "FROM " & tableName & " jo " & _
    "LEFT JOIN " & detailTableName & " jd " & _
    "  ON jd.JOB = jo.JOB " & _
    "  AND jd.SUFFIX = jo.SUFFIX " & _
    "  AND CAST(jd.SEQ AS CHAR(6)) BETWEEN CAST(jo.ROUTER_SEQ AS CHAR(6)) " & _
    "      AND CAST((CAST(jo.ROUTER_SEQ AS INTEGER) + 99) AS CHAR(6)) " & _
    "WHERE jo.DATE_COMPLETED = '" & dateValue & "' " & _
    "  AND jo.SEQ < 990000"

  queryError = ""
  On Error Resume Next
  rs.Open query, conn, 0, 1
  If Err.Number <> 0 Then
    queryError = Err.Description
    Err.Clear
    QueryTableRows = "[]"
    On Error GoTo 0
    Exit Function
  End If
  On Error GoTo 0

  QueryTableRows = RecordsetToJSON(rs)
End Function

Sub Cleanup(ByRef rsObj, ByRef connObj)
  On Error Resume Next
  If Not rsObj Is Nothing Then
    If rsObj.State = 1 Then rsObj.Close
    Set rsObj = Nothing
  End If
  If Not connObj Is Nothing Then
    If connObj.State = 1 Then connObj.Close
    Set connObj = Nothing
  End If
  On Error GoTo 0
End Sub

Function RecordsetToJSON(rsObj)
  If rsObj.EOF Then
    RecordsetToJSON = "[]"
    Exit Function
  End If

  Dim json, record, field
  json = "["

  Do Until rsObj.EOF
    record = "{"
    For Each field In rsObj.Fields
      record = record & """" & field.Name & """:" & ToJSONValue(field.Value) & ","
    Next

    If Right(record, 1) = "," Then
      record = Left(record, Len(record) - 1)
    End If
    record = record & "}"
    json = json & record & ","
    rsObj.MoveNext
  Loop

  If Right(json, 1) = "," Then
    json = Left(json, Len(json) - 1)
  End If
  json = json & "]"
  RecordsetToJSON = json
End Function

Function ToJSONValue(val)
  If IsNull(val) Then
    ToJSONValue = "null"
  Else
    ToJSONValue = """" & EscapeJSON(CStr(val)) & """"
  End If
End Function

Function EscapeJSON(str)
  str = Replace(str, "\", "\\")
  str = Replace(str, """", """""")
  str = Replace(str, "/", "\/")
  str = Replace(str, Chr(8), "\b")
  str = Replace(str, Chr(12), "\f")
  str = Replace(str, Chr(10), "\n")
  str = Replace(str, Chr(13), "\r")
  str = Replace(str, Chr(9), "\t")
  EscapeJSON = str
End Function

Function IsValidDateArg(str)
  Dim re
  Set re = New RegExp
  re.Pattern = "^[0-9]{6}$"
  IsValidDateArg = re.Test(str)
End Function

Function IsMissingEnvValue(val, key)
  IsMissingEnvValue = (val = "" Or val = ("%" & key & "%"))
End Function
