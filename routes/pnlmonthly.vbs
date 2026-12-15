Option Explicit

Dim conn, rs, fso, WshShell, file, line
Dim DocumentsPath, CIQMSPath, envPath, dsn, uid, pwd
Dim operation, yearValue, monthValue, glAccount, sqlQuery, output
Dim accountDescriptions

On Error Resume Next

If WScript.Arguments.Count < 2 Then QuitWithError "Missing query operation or parameters"
operation = WScript.Arguments(0)

Set fso = CreateObject("Scripting.FileSystemObject")
Set WshShell = CreateObject("WScript.Shell")
DocumentsPath = WshShell.SpecialFolders("MyDocuments")
CIQMSPath = DocumentsPath & "\CIQMS"
If UCase(WshShell.ExpandEnvironmentStrings("%COMPUTERNAME%")) = "QUALITY-MGR" Then
  CIQMSPath = DocumentsPath & "\CIQMS1"
End If

envPath = CIQMSPath & "\.env"
Set file = fso.OpenTextFile(envPath, 1)
If Err.Number <> 0 Then
  Err.Clear
  envPath = fso.GetParentFolderName(CIQMSPath) & "\.env"
  Set file = fso.OpenTextFile(envPath, 1)
End If
If Err.Number <> 0 Then QuitWithError "Unable to open .env file: " & Err.Description

dsn = Trim(WshShell.ExpandEnvironmentStrings("%GLOBAL_DSN%"))
uid = Trim(WshShell.ExpandEnvironmentStrings("%GLOBAL_UID%"))
pwd = Trim(WshShell.ExpandEnvironmentStrings("%GLOBAL_PWD%"))
If dsn = "%GLOBAL_DSN%" Then dsn = ""
If uid = "%GLOBAL_UID%" Then uid = ""
If pwd = "%GLOBAL_PWD%" Then pwd = ""

Do While Not file.AtEndOfStream
  line = Trim(file.ReadLine)
  If dsn = "" And Left(line, 11) = "GLOBAL_DSN=" Then dsn = Mid(line, 12)
  If uid = "" And Left(line, 11) = "GLOBAL_UID=" Then uid = Mid(line, 12)
  If pwd = "" And Left(line, 11) = "GLOBAL_PWD=" Then pwd = Mid(line, 12)
Loop
file.Close

If dsn = "" Or uid = "" Or pwd = "" Then
  QuitWithError "GLOBAL_DSN, GLOBAL_UID, or GLOBAL_PWD is missing"
End If

Set conn = CreateObject("ADODB.Connection")
conn.CommandTimeout = 180
conn.Open "DSN=" & dsn & ";UID=" & uid & ";PWD=" & pwd
If Err.Number <> 0 Then QuitWithError "ODBC connection failed: " & Err.Description

Select Case operation
  Case "account-details"
    RequireArgumentCount 3
    yearValue = CStr(CInt(WScript.Arguments(1)))
    monthValue = PadMonth(CInt(WScript.Arguments(2)))
    sqlQuery = "SELECT gd.GL_ACCOUNT, " & CategoryExpression("gd.GL_ACCOUNT") & " AS CATEGORY, " & _
      "SUM(gd.AMOUNT) AS TOTAL, COUNT(*) AS TRANSACTION_COUNT " & _
      "FROM GL_DETAIL gd " & _
      "WHERE gd.POST_DATE >= '" & yearValue & monthValue & "01' " & _
      "AND gd.POST_DATE <= '" & yearValue & monthValue & "31' " & _
      "AND gd.GL_ACCOUNT >= 400 AND ((gd.GL_ACCOUNT BETWEEN 400 AND 499 AND gd.DB_CR_FLAG = 'C') " & _
      "OR (gd.GL_ACCOUNT BETWEEN 500 AND 999 AND gd.DB_CR_FLAG = 'D')) " & _
      "GROUP BY gd.GL_ACCOUNT ORDER BY gd.GL_ACCOUNT"

  Case "account-transactions"
    RequireArgumentCount 4
    yearValue = CStr(CInt(WScript.Arguments(1)))
    monthValue = PadMonth(CInt(WScript.Arguments(2)))
    glAccount = SqlString(WScript.Arguments(3))
    sqlQuery = "SELECT gd.GL_ACCOUNT, gd.POST_DATE, gd.BATCH_NUM, gd.BATCH_LINE, gd.REFERENCE, " & _
      "gd.AMOUNT, gd.DESCR, gd.VENDOR, gd.APPL_TYPE, gd.TRAN_TYPE, gd.INVOICE_NO, gd.DB_CR_FLAG " & _
      "FROM GL_DETAIL gd WHERE gd.POST_DATE >= '" & yearValue & monthValue & "01' " & _
      "AND gd.POST_DATE <= '" & yearValue & monthValue & "31' " & _
      "AND gd.GL_ACCOUNT = '" & glAccount & "' AND ((gd.GL_ACCOUNT BETWEEN 400 AND 499 AND gd.DB_CR_FLAG = 'C') " & _
      "OR (gd.GL_ACCOUNT >= 500 AND gd.DB_CR_FLAG = 'D')) " & _
      "ORDER BY gd.POST_DATE, gd.BATCH_NUM, gd.BATCH_LINE"

  Case "yearly-trend"
    RequireArgumentCount 2
    yearValue = CStr(CInt(WScript.Arguments(1)))
    sqlQuery = "SELECT " & DateMonthExpression("gd.POST_DATE") & " AS MONTH, " & _
      CategoryExpression("gd.GL_ACCOUNT") & " AS CATEGORY, SUM(ABS(gd.AMOUNT)) AS TOTAL " & _
      "FROM GL_DETAIL gd WHERE gd.POST_DATE >= '" & yearValue & "0101' " & _
      "AND gd.POST_DATE <= '" & yearValue & "1231' " & _
      "AND gd.GL_ACCOUNT >= 400 AND ((gd.GL_ACCOUNT BETWEEN 400 AND 499 AND gd.DB_CR_FLAG = 'C') " & _
      "OR (gd.GL_ACCOUNT BETWEEN 500 AND 999 AND gd.DB_CR_FLAG = 'D')) " & _
      "GROUP BY " & DateMonthExpression("gd.POST_DATE") & ", " & CategoryExpression("gd.GL_ACCOUNT") & _
      " UNION ALL SELECT " & DateMonthExpression("aoi.DATE_INVOICE") & " AS MONTH, 'Revenue' AS CATEGORY, " & _
      "SUM(aoi.AMT_INVOICE) AS TOTAL FROM AR_OPEN_ITEMS aoi WHERE aoi.DATE_INVOICE >= '" & yearValue & "0101' " & _
      "AND aoi.DATE_INVOICE <= '" & yearValue & "1231' AND NOT EXISTS (" & _
      "SELECT 1 FROM GL_DETAIL gd2 WHERE gd2.GL_ACCOUNT BETWEEN 400 AND 499 AND gd2.DB_CR_FLAG = 'C' " & _
      "AND gd2.INVOICE_NO = aoi.INVOICE) GROUP BY " & DateMonthExpression("aoi.DATE_INVOICE") & _
      " UNION ALL SELECT " & DateMonthExpression("apo.DATE_INVOICE") & " AS MONTH, " & _
      CategoryExpression("vm.NORMAL_GL_ACCOUNT") & " AS CATEGORY, SUM(apo.AMT_INVOICE) AS TOTAL " & _
      "FROM AP_OPEN_ITEMS apo LEFT JOIN VENDOR_MASTER vm ON apo.VENDOR = vm.VENDOR AND vm.REC = '1' " & _
      "WHERE apo.DATE_INVOICE >= '" & yearValue & "0101' AND apo.DATE_INVOICE <= '" & yearValue & "1231' " & _
      "AND vm.NORMAL_GL_ACCOUNT IS NOT NULL AND vm.NORMAL_GL_ACCOUNT BETWEEN 400 AND 999 " & _
      "AND NOT EXISTS (SELECT 1 FROM GL_DETAIL gd3 WHERE gd3.DB_CR_FLAG = 'D' AND gd3.INVOICE_NO = apo.INVOICE) " & _
      "GROUP BY " & DateMonthExpression("apo.DATE_INVOICE") & ", " & CategoryExpression("vm.NORMAL_GL_ACCOUNT")

  Case "annual-trend"
    RequireArgumentCount 2
    yearValue = CStr(CInt(WScript.Arguments(1)))
    sqlQuery = "SELECT " & DateYearExpression("gd.POST_DATE") & " AS YEAR, " & _
      CategoryExpression("gd.GL_ACCOUNT") & " AS CATEGORY, " & _
      "SUM(CASE WHEN gd.GL_ACCOUNT BETWEEN 400 AND 499 THEN ABS(gd.AMOUNT) " & _
      "WHEN gd.GL_ACCOUNT BETWEEN 445 AND 447 OR gd.GL_ACCOUNT BETWEEN 707 AND 750 THEN " & _
      "CASE WHEN gd.DB_CR_FLAG = 'C' THEN ABS(gd.AMOUNT) ELSE -ABS(gd.AMOUNT) END " & _
      "ELSE CASE WHEN gd.DB_CR_FLAG = 'C' THEN -ABS(gd.AMOUNT) ELSE ABS(gd.AMOUNT) END END) AS TOTAL " & _
      "FROM GL_DETAIL gd WHERE gd.GL_ACCOUNT >= 400 AND gd.POST_DATE >= '" & yearValue & "0101' " & _
      "GROUP BY " & DateYearExpression("gd.POST_DATE") & ", " & CategoryExpression("gd.GL_ACCOUNT") & _
      " ORDER BY YEAR, CATEGORY"

  Case "annual-account-details"
    RequireArgumentCount 2
    yearValue = CStr(CInt(WScript.Arguments(1)))
    sqlQuery = "SELECT gd.GL_ACCOUNT, " & _
      CategoryExpression("gd.GL_ACCOUNT") & " AS CATEGORY, " & _
      "SUM(CASE WHEN gd.GL_ACCOUNT BETWEEN 400 AND 499 THEN " & _
      "CASE WHEN gd.DB_CR_FLAG = 'C' THEN ABS(gd.AMOUNT) ELSE -ABS(gd.AMOUNT) END ELSE " & _
      "CASE WHEN gd.DB_CR_FLAG = 'C' THEN -ABS(gd.AMOUNT) ELSE ABS(gd.AMOUNT) END END) AS TOTAL, " & _
      "COUNT(*) AS TRANSACTION_COUNT FROM GL_DETAIL gd " & _
      "WHERE gd.POST_DATE >= '" & yearValue & "0101' AND gd.POST_DATE <= '" & yearValue & "1231' " & _
      "AND gd.GL_ACCOUNT >= 400 GROUP BY gd.GL_ACCOUNT ORDER BY gd.GL_ACCOUNT"

  Case "annual-account-transactions"
    RequireArgumentCount 3
    yearValue = CStr(CInt(WScript.Arguments(1)))
    glAccount = SqlString(WScript.Arguments(2))
    sqlQuery = "SELECT POST_DATE, BATCH_NUM, BATCH_LINE, REFERENCE, AMOUNT, DESCR, VENDOR, DB_CR_FLAG " & _
      "FROM GL_DETAIL WHERE POST_DATE >= '" & yearValue & "0101' AND POST_DATE <= '" & yearValue & "1231' " & _
      "AND GL_ACCOUNT = '" & glAccount & "' ORDER BY POST_DATE, BATCH_NUM, BATCH_LINE"

  Case Else
    QuitWithError "Unknown P&L query operation: " & operation
End Select

If operation = "account-details" Or operation = "annual-account-details" Then
  LoadAccountDescriptions
End If

Set rs = CreateObject("ADODB.Recordset")
rs.Open sqlQuery, conn, 3, 1
If Err.Number <> 0 Then QuitWithError "P&L ODBC query failed: " & Err.Description

output = RecordsetToJSON(rs)
WScript.StdOut.Write output
CloseResources
On Error GoTo 0

Function DateYearExpression(fieldName)
  DateYearExpression = "SUBSTRING(RTRIM(" & fieldName & "), 1, 4)"
End Function

Function DateMonthExpression(fieldName)
  DateMonthExpression = "SUBSTRING(RTRIM(" & fieldName & "), 5, 2)"
End Function

Function CategoryExpression(fieldName)
  CategoryExpression = "CASE WHEN " & fieldName & " BETWEEN 400 AND 499 THEN 'Revenue' " & _
    "WHEN " & fieldName & " BETWEEN 500 AND 599 THEN 'COGS' " & _
    "WHEN " & fieldName & " BETWEEN 600 AND 799 THEN 'SG&A' " & _
    "WHEN (" & fieldName & " BETWEEN 445 AND 447 OR " & fieldName & " BETWEEN 707 AND 750) THEN 'Other Income/Expense' " & _
    "WHEN " & fieldName & " BETWEEN 900 AND 999 THEN 'Taxes' ELSE 'Unclassified' END"
End Function

Function RecordsetToJSON(recordset)
  Dim result, record, field, value, fieldName, glValue
  result = "["
  Do Until recordset.EOF
    record = "{"
    For Each field In recordset.Fields
      fieldName = UCase(field.Name)
      value = field.Value
      record = record & """" & EscapeJSON(fieldName) & """:"
      If IsNull(value) Then
        record = record & "null,"
      ElseIf IsNumericField(field.Type) Then
        record = record & NumericValue(value) & ","
      ElseIf Right(fieldName, 4) = "DATE" Then
        record = record & """" & EscapeJSON(FormatDateValue(value)) & ""","
      Else
        record = record & """" & EscapeJSON(Trim(CStr(value))) & ""","
      End If
    Next
    If Not IsEmpty(accountDescriptions) Then
      glValue = Trim(CStr(recordset.Fields("GL_ACCOUNT").Value))
      If accountDescriptions.Exists(glValue) Then
        record = record & """ACCOUNT_DESCR"":""" & _
          EscapeJSON(accountDescriptions.Item(glValue)) & ""","
      End If
    End If
    result = result & Left(record, Len(record) - 1) & "},"
    recordset.MoveNext
  Loop
  If Right(result, 1) = "," Then result = Left(result, Len(result) - 1)
  RecordsetToJSON = result & "]"
End Function

Sub LoadAccountDescriptions()
  Dim namesRs, account
  Set namesRs = CreateObject("ADODB.Recordset")
  Set accountDescriptions = CreateObject("Scripting.Dictionary")
  namesRs.Open "SELECT GL_ACCOUNT, DESCR FROM GL_MASTER WHERE GL_ACCOUNT BETWEEN 400 AND 999", conn, 3, 1
  If Err.Number <> 0 Then
    Err.Clear
    If namesRs.State = 1 Then namesRs.Close
    Exit Sub
  End If

  Do Until namesRs.EOF
    account = Trim(CStr(namesRs.Fields("GL_ACCOUNT").Value))
    If Not IsNull(namesRs.Fields("DESCR").Value) Then
      accountDescriptions.Item(account) = Trim(CStr(namesRs.Fields("DESCR").Value))
    End If
    namesRs.MoveNext
  Loop
  namesRs.Close
End Sub

Function FormatDateValue(value)
  Dim rawDate
  rawDate = Trim(CStr(value))
  If Len(rawDate) = 8 And IsNumeric(rawDate) Then
    FormatDateValue = Left(rawDate, 4) & "-" & Mid(rawDate, 5, 2) & "-" & Right(rawDate, 2)
  Else
    FormatDateValue = rawDate
  End If
End Function

Function PadMonth(value)
  PadMonth = Right("0" & CStr(value), 2)
End Function

Function NumericValue(value)
  NumericValue = Replace(CStr(CDbl(value)), ",", ".")
End Function

Function IsNumericField(fieldType)
  Select Case fieldType
    Case 2, 3, 4, 5, 6, 14, 16, 17, 18, 19, 20, 21
      IsNumericField = True
    Case Else
      IsNumericField = False
  End Select
End Function

Function EscapeJSON(value)
  EscapeJSON = Replace(CStr(value), "\", "\\")
  EscapeJSON = Replace(EscapeJSON, """", "\""")
  EscapeJSON = Replace(EscapeJSON, vbCr, "\r")
  EscapeJSON = Replace(EscapeJSON, vbLf, "\n")
  EscapeJSON = Replace(EscapeJSON, vbTab, "\t")
End Function

Function SqlString(value)
  SqlString = Replace(CStr(value), "'", "''")
End Function

Sub RequireArgumentCount(expected)
  If WScript.Arguments.Count < expected Then
    QuitWithError "Missing parameters for operation: " & operation
  End If
End Sub

Sub QuitWithError(message)
  WriteError message
  CloseResources
  WScript.Quit 1
End Sub

Sub WriteError(message)
  WScript.StdOut.Write "{""error"":""" & EscapeJSON(message) & """}"
End Sub

Sub CloseResources()
  On Error Resume Next
  If Not rs Is Nothing Then
    If rs.State = 1 Then rs.Close
    Set rs = Nothing
  End If
  If Not conn Is Nothing Then
    If conn.State = 1 Then conn.Close
    Set conn = Nothing
  End If
  On Error GoTo 0
End Sub
