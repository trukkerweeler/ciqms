Option Explicit

Dim conn, rs, fso, WshShell, file, line
Dim DocumentsPath, CIQMSPath, envPath, dsn, uid, pwd
Dim operation, yearValue, monthValue, category, startYear, endYear
Dim sqlQuery, dateYear, dateMonth, output

On Error Resume Next

If WScript.Arguments.Count < 2 Then
  WriteError "Missing query operation or parameters"
  WScript.Quit 1
End If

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
If Err.Number <> 0 Then
  WriteError "Unable to open .env file: " & Err.Description
  WScript.Quit 1
End If

Do While Not file.AtEndOfStream
  line = Trim(file.ReadLine)
  If Left(line, 11) = "GLOBAL_DSN=" Then dsn = Mid(line, 12)
  If Left(line, 11) = "GLOBAL_UID=" Then uid = Mid(line, 12)
  If Left(line, 11) = "GLOBAL_PWD=" Then pwd = Mid(line, 12)
Loop
file.Close

If dsn = "" Or uid = "" Or pwd = "" Then
  WriteError "GLOBAL_DSN, GLOBAL_UID, or GLOBAL_PWD is missing"
  WScript.Quit 1
End If

Set conn = CreateObject("ADODB.Connection")
conn.Open "DSN=" & dsn & ";UID=" & uid & ";PWD=" & pwd
If Err.Number <> 0 Then
  WriteError "ODBC connection failed: " & Err.Description
  WScript.Quit 1
End If

Select Case operation
  Case "category-details"
    If WScript.Arguments.Count < 3 Then QuitWithError "Missing year or month"
    yearValue = CStr(CInt(WScript.Arguments(1)))
    monthValue = PadMonth(CInt(WScript.Arguments(2)))
    dateYear = "SUBSTRING(DATE_ORDER, 1, 4)"
    dateMonth = "SUBSTRING(DATE_ORDER, 5, 2)"
    sqlQuery = "SELECT CASE WHEN PROD_LINE IS NULL OR RTRIM(PROD_LINE) = '' THEN 'Unassigned' " & _
      "ELSE RTRIM(PROD_LINE) END AS CATEGORY, " & _
      "SUM(TOTAL_DOLLARS) AS ORDER_VALUE, COUNT(*) AS ORDER_COUNT " & _
      "FROM ORDER_BOOKING WHERE " & dateYear & " = '" & yearValue & "' " & _
      "AND " & dateMonth & " = '" & monthValue & "' AND TOTAL_DOLLARS > 0 " & _
      "GROUP BY CASE WHEN PROD_LINE IS NULL OR RTRIM(PROD_LINE) = '' THEN 'Unassigned' " & _
      "ELSE RTRIM(PROD_LINE) END ORDER BY CATEGORY"

  Case "category-orders"
    If WScript.Arguments.Count < 4 Then QuitWithError "Missing year, month, or category"
    yearValue = CStr(CInt(WScript.Arguments(1)))
    monthValue = PadMonth(CInt(WScript.Arguments(2)))
    category = WScript.Arguments(3)
    dateYear = "SUBSTRING(DATE_ORDER, 1, 4)"
    dateMonth = "SUBSTRING(DATE_ORDER, 5, 2)"
    sqlQuery = "SELECT ORDER_NO AS ORDER_NUMBER, DATE_ORDER AS ORDER_DATE, " & _
      "CUSTOMER, PART AS DESCRIPTION, TOTAL_DOLLARS AS ORDER_VALUE " & _
      "FROM ORDER_BOOKING WHERE " & dateYear & " = '" & yearValue & "' " & _
      "AND " & dateMonth & " = '" & monthValue & "' AND " & _
      "(RTRIM(PROD_LINE) = '" & SqlString(category) & "' OR " & _
      "('" & SqlString(category) & "' = 'Unassigned' AND " & _
      "(PROD_LINE IS NULL OR RTRIM(PROD_LINE) = ''))) " & _
      "AND TOTAL_DOLLARS > 0 ORDER BY DATE_ORDER DESC, ORDER_NO"

  Case "yearly-trend"
    yearValue = CStr(CInt(WScript.Arguments(1)))
    dateYear = "SUBSTRING(DATE_ORDER, 1, 4)"
    dateMonth = "SUBSTRING(DATE_ORDER, 5, 2)"
    sqlQuery = "SELECT " & dateMonth & " AS BOOKING_MONTH, " & _
      "SUM(TOTAL_DOLLARS) AS BOOKING_VALUE, COUNT(*) AS ORDER_COUNT " & _
      "FROM ORDER_BOOKING WHERE " & dateYear & " = '" & yearValue & "' " & _
      "AND TOTAL_DOLLARS > 0 GROUP BY " & dateMonth & " ORDER BY BOOKING_MONTH"

  Case "yoy-data"
    If WScript.Arguments.Count < 3 Then QuitWithError "Missing start year or end year"
    startYear = CInt(WScript.Arguments(1))
    endYear = CInt(WScript.Arguments(2))
    dateYear = "SUBSTRING(DATE_ORDER, 1, 4)"
    dateMonth = "SUBSTRING(DATE_ORDER, 5, 2)"
    sqlQuery = "SELECT " & dateYear & " AS BOOKING_YEAR, " & dateMonth & " AS BOOKING_MONTH, " & _
      "SUM(TOTAL_DOLLARS) AS TOTAL " & _
      "FROM ORDER_BOOKING WHERE " & dateYear & " >= '" & CStr(startYear) & "' " & _
      "AND " & dateYear & " <= '" & CStr(endYear) & "' AND TOTAL_DOLLARS > 0 " & _
      "GROUP BY " & dateYear & ", " & dateMonth & " " & _
      "ORDER BY BOOKING_YEAR, BOOKING_MONTH"

  Case Else
    QuitWithError "Unknown booking query operation: " & operation
End Select

Set rs = CreateObject("ADODB.Recordset")
rs.Open sqlQuery, conn, 3, 1
If Err.Number <> 0 Then
  WriteError "ORDER_BOOKING query failed: " & Err.Description
  CloseResources
  WScript.Quit 1
End If

output = RecordsetToJSON(rs, operation)
WScript.StdOut.Write output
CloseResources
On Error GoTo 0

Function RecordsetToJSON(recordset, reportType)
  Dim result, rowIndex, monthNumber, yearNumber
  Dim totals(11), counts(11), yoyTotals()
  Dim field, value, record

  If reportType = "yearly-trend" Then
    Do Until recordset.EOF
      monthNumber = CInt(recordset.Fields("BOOKING_MONTH").Value)
      If monthNumber >= 1 And monthNumber <= 12 Then
        totals(monthNumber - 1) = CDbl(recordset.Fields("BOOKING_VALUE").Value)
        counts(monthNumber - 1) = CLng(recordset.Fields("ORDER_COUNT").Value)
      End If
      recordset.MoveNext
    Loop
    result = "["
    For rowIndex = 1 To 12
      result = result & "{""month"":" & rowIndex & _
        ",""bookingValue"":" & NumericValue(totals(rowIndex - 1)) & _
        ",""orderCount"":" & NumericValue(counts(rowIndex - 1)) & "},"
    Next
    RecordsetToJSON = Left(result, Len(result) - 1) & "]"
    Exit Function
  End If

  If reportType = "yoy-data" Then
    ReDim yoyTotals(endYear - startYear, 12)
    Do Until recordset.EOF
      yearNumber = CInt(recordset.Fields("BOOKING_YEAR").Value)
      monthNumber = CInt(recordset.Fields("BOOKING_MONTH").Value)
      If yearNumber >= startYear And yearNumber <= endYear And _
        monthNumber >= 1 And monthNumber <= 12 Then
        yoyTotals(yearNumber - startYear, monthNumber) = CDbl(recordset.Fields("TOTAL").Value)
      End If
      recordset.MoveNext
    Loop

    result = "["
    For yearNumber = startYear To endYear
      For monthNumber = 1 To 12
        result = result & "{""year"":" & yearNumber & _
          ",""month"":" & monthNumber & _
          ",""total"":" & NumericValue(yoyTotals(yearNumber - startYear, monthNumber)) & "},"
      Next
    Next
    RecordsetToJSON = Left(result, Len(result) - 1) & "]"
    Exit Function
  End If

  result = "["
  Do Until recordset.EOF
    record = "{"
    For Each field In recordset.Fields
      value = field.Value
      record = record & """" & EscapeJSON(field.Name) & """:"
      If IsNull(value) Then
        record = record & "null,"
      ElseIf IsNumericField(field.Type) Then
        record = record & NumericValue(value) & ","
      Else
        If UCase(field.Name) = "ORDER_DATE" Then
          record = record & """" & EscapeJSON(FormatOrderDate(value)) & ""","
        Else
          record = record & """" & EscapeJSON(Trim(CStr(value))) & ""","
        End If
      End If
    Next
    result = result & Left(record, Len(record) - 1) & "},"
    recordset.MoveNext
  Loop
  If Right(result, 1) = "," Then result = Left(result, Len(result) - 1)
  RecordsetToJSON = result & "]"
End Function

Function PadMonth(value)
  PadMonth = Right("0" & CStr(value), 2)
End Function

Function NumericValue(value)
  NumericValue = Replace(CStr(CDbl(value)), ",", ".")
End Function

Function FormatOrderDate(value)
  Dim rawDate
  rawDate = Trim(CStr(value))
  If Len(rawDate) = 8 And IsNumeric(rawDate) Then
    FormatOrderDate = Left(rawDate, 4) & "-" & _
      Mid(rawDate, 5, 2) & "-" & Right(rawDate, 2)
  Else
    FormatOrderDate = rawDate
  End If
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
