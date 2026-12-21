# RMP 算子與連線分析

來源 SHA-256：`a3d7b1478fe5dd8b2c422c17389e6758df0d2c38a3f5e715f170ac51b7fc156c`。RapidMiner 12.1.001；44 個啟用子算子，36 個 Replace。

順序由 connect 主線追蹤；38 之後為兩個輸出分支。下表記錄 XML 中的參數與連線；原始本機路徑已遮蔽。未列參數的 RapidMiner 預設值仍需以相同版本查證。

## 01 01 - Read xlsx
- class：`read_excel`；activated：true；compatibility：`10.3.001`
- parameters：`{"excel_file": "[已遮蔽本機路徑]", "sheet_selection": "sheet number", "sheet_number": "1", "imported_cell_range": "A1", "encoding": "SYSTEM", "use_header_row": "true", "header_row": "1", "first_row_as_names": "true", "date_format": "", "time_zone": "Asia/Taipei", "locale": "English (United States)", "read_all_values_as_polynominal": "true", "read_not_matching_values_as_missings": "false"}`
- lists：`{"annotations": [], "data_set_meta_data_information": [{"key": "0", "value": "個案姓名.true.polynominal.attribute"}, {"key": "1", "value": "性別.true.polynominal.attribute"}, {"key": "2", "value": "區別.true.polynominal.attribute"}, {"key": "3", "value": "里別.true.polynominal.attribute"}, {"key": "4", "value": "身分證字號.true.polynominal.attribute"}, {"key": "5", "value": "出生日期.true.integer.attribute"}, {"key": "6", "value": "連絡電話.true.polynominal.attribute"}, {"key": "7", "value": "手機.true.polynominal.attribute"}, {"key": "8", "value": "居住地址.true.polynominal.attribute"}, {"key": "9", "value": "戶籍地址.true.polynominal.attribute"}, {"key": "10", "value": "聯絡人.true.polynominal.attribute"}]}`
- inputs：`[]`
- outputs：`[{"from_op": "01 - Read xlsx", "from_port": "output", "to_op": "02 - 建立清洗欄位副本", "to_port": "example set input"}]`

## 02 02 - 建立清洗欄位副本
- class：`generate_attributes`；activated：true；compatibility：`12.1.001`
- parameters：`{"keep_all": "true"}`
- lists：`{"function_descriptions": [{"key": "Clean_個案姓名", "value": "[個案姓名]"}, {"key": "Clean_性別", "value": "[性別]"}, {"key": "Clean_區別", "value": "[區別]"}, {"key": "Clean_里別", "value": "[里別]"}, {"key": "Clean_身分證字號", "value": "[身分證字號]"}, {"key": "Clean_出生日期", "value": "[出生日期]"}, {"key": "Clean_連絡電話", "value": "[連絡電話]"}, {"key": "Clean_手機", "value": "[手機]"}, {"key": "Clean_居住地址", "value": "[居住地址]"}, {"key": "Clean_戶籍地址", "value": "[戶籍地址]"}, {"key": "Extracted_聯絡人姓名", "value": "[聯絡人]"}, {"key": "Extracted_聯絡人電話", "value": "[聯絡人]"}]}`
- inputs：`[{"from_op": "01 - Read xlsx", "from_port": "output", "to_op": "02 - 建立清洗欄位副本", "to_port": "example set input"}]`
- outputs：`[{"from_op": "02 - 建立清洗欄位副本", "from_port": "example set output", "to_op": "03 - 清除換行與 Tab", "to_port": "example set input"}]`

## 03 03 - 清除換行與 Tab
- class：`replace`；activated：true；compatibility：`12.1.001`
- parameters：`{"attribute_filter_type": "regular_expression", "attribute": "", "attributes": "", "regular_expression": "^(Clean_|Extracted_).*", "use_except_expression": "false", "value_type": "nominal", "use_value_type_exception": "false", "except_value_type": "file_path", "block_type": "single_value", "use_block_type_exception": "false", "except_block_type": "single_value", "invert_selection": "false", "include_special_attributes": "false", "replace_what": "[\\r\\n\\t]+", "replace_by": " "}`
- lists：`{}`
- inputs：`[{"from_op": "02 - 建立清洗欄位副本", "from_port": "example set output", "to_op": "03 - 清除換行與 Tab", "to_port": "example set input"}]`
- outputs：`[{"from_op": "03 - 清除換行與 Tab", "from_port": "example set output", "to_op": "04 - Normalize Spaces", "to_port": "example set input"}]`

## 04 04 - Normalize Spaces
- class：`replace`；activated：true；compatibility：`12.1.001`
- parameters：`{"attribute_filter_type": "regular_expression", "attribute": "", "attributes": "", "regular_expression": "^(Clean_|Extracted_).*", "use_except_expression": "false", "value_type": "nominal", "use_value_type_exception": "false", "except_value_type": "file_path", "block_type": "single_value", "use_block_type_exception": "false", "except_block_type": "single_value", "invert_selection": "false", "include_special_attributes": "false", "replace_what": "[ 　\\u00A0]+", "replace_by": " "}`
- lists：`{}`
- inputs：`[{"from_op": "03 - 清除換行與 Tab", "from_port": "example set output", "to_op": "04 - Normalize Spaces", "to_port": "example set input"}]`
- outputs：`[{"from_op": "04 - Normalize Spaces", "from_port": "example set output", "to_op": "05 - Trim Spaces", "to_port": "example set input"}]`

## 05 05 - Trim Spaces
- class：`replace`；activated：true；compatibility：`12.1.001`
- parameters：`{"attribute_filter_type": "regular_expression", "attribute": "", "attributes": "", "regular_expression": "^(Clean_|Extracted_).*", "use_except_expression": "false", "value_type": "nominal", "use_value_type_exception": "false", "except_value_type": "file_path", "block_type": "single_value", "use_block_type_exception": "false", "except_block_type": "single_value", "invert_selection": "false", "include_special_attributes": "false", "replace_what": "^\\s+|\\s+$"}`
- lists：`{}`
- inputs：`[{"from_op": "04 - Normalize Spaces", "from_port": "example set output", "to_op": "05 - Trim Spaces", "to_port": "example set input"}]`
- outputs：`[{"from_op": "05 - Trim Spaces", "from_port": "example set output", "to_op": "06 - 將無效值轉成空白", "to_port": "example set input"}]`

## 06 06 - 將無效值轉成空白
- class：`replace`；activated：true；compatibility：`12.1.001`
- parameters：`{"attribute_filter_type": "regular_expression", "attribute": "", "attributes": "", "regular_expression": "^Clean_.*", "use_except_expression": "false", "value_type": "nominal", "use_value_type_exception": "false", "except_value_type": "file_path", "block_type": "single_value", "use_block_type_exception": "false", "except_block_type": "single_value", "invert_selection": "false", "include_special_attributes": "false", "replace_what": "^(?:\\.|無|未知)$"}`
- lists：`{}`
- inputs：`[{"from_op": "05 - Trim Spaces", "from_port": "example set output", "to_op": "06 - 將無效值轉成空白", "to_port": "example set input"}]`
- outputs：`[{"from_op": "06 - 將無效值轉成空白", "from_port": "example set output", "to_op": "全形數字 ０ to 0", "to_port": "example set input"}]`

## 07 全形數字 ０ to 0
- class：`replace`；activated：true；compatibility：`12.1.001`
- parameters：`{"attribute_filter_type": "subset", "attribute": "", "attributes": "|Clean_居住地址|Clean_戶籍地址|", "use_except_expression": "false", "value_type": "nominal", "use_value_type_exception": "false", "except_value_type": "file_path", "block_type": "single_value", "use_block_type_exception": "false", "except_block_type": "single_value", "invert_selection": "false", "include_special_attributes": "false", "replace_what": "０", "replace_by": "0"}`
- lists：`{}`
- inputs：`[{"from_op": "06 - 將無效值轉成空白", "from_port": "example set output", "to_op": "全形數字 ０ to 0", "to_port": "example set input"}]`
- outputs：`[{"from_op": "全形數字 ０ to 0", "from_port": "example set output", "to_op": "全形數字 １ to 1", "to_port": "example set input"}]`

## 08 全形數字 １ to 1
- class：`replace`；activated：true；compatibility：`12.1.001`
- parameters：`{"attribute_filter_type": "subset", "attribute": "", "attributes": "|Clean_居住地址|Clean_戶籍地址|", "use_except_expression": "false", "value_type": "nominal", "use_value_type_exception": "false", "except_value_type": "file_path", "block_type": "single_value", "use_block_type_exception": "false", "except_block_type": "single_value", "invert_selection": "false", "include_special_attributes": "false", "replace_what": "１", "replace_by": "1"}`
- lists：`{}`
- inputs：`[{"from_op": "全形數字 ０ to 0", "from_port": "example set output", "to_op": "全形數字 １ to 1", "to_port": "example set input"}]`
- outputs：`[{"from_op": "全形數字 １ to 1", "from_port": "example set output", "to_op": "全形數字 ２ to 2", "to_port": "example set input"}]`

## 09 全形數字 ２ to 2
- class：`replace`；activated：true；compatibility：`12.1.001`
- parameters：`{"attribute_filter_type": "subset", "attribute": "", "attributes": "|Clean_居住地址|Clean_戶籍地址|", "use_except_expression": "false", "value_type": "nominal", "use_value_type_exception": "false", "except_value_type": "file_path", "block_type": "single_value", "use_block_type_exception": "false", "except_block_type": "single_value", "invert_selection": "false", "include_special_attributes": "false", "replace_what": "２", "replace_by": "2"}`
- lists：`{}`
- inputs：`[{"from_op": "全形數字 １ to 1", "from_port": "example set output", "to_op": "全形數字 ２ to 2", "to_port": "example set input"}]`
- outputs：`[{"from_op": "全形數字 ２ to 2", "from_port": "example set output", "to_op": "全形數字 ３ to 3", "to_port": "example set input"}]`

## 10 全形數字 ３ to 3
- class：`replace`；activated：true；compatibility：`12.1.001`
- parameters：`{"attribute_filter_type": "subset", "attribute": "", "attributes": "|Clean_居住地址|Clean_戶籍地址|", "use_except_expression": "false", "value_type": "nominal", "use_value_type_exception": "false", "except_value_type": "file_path", "block_type": "single_value", "use_block_type_exception": "false", "except_block_type": "single_value", "invert_selection": "false", "include_special_attributes": "false", "replace_what": "３", "replace_by": "3"}`
- lists：`{}`
- inputs：`[{"from_op": "全形數字 ２ to 2", "from_port": "example set output", "to_op": "全形數字 ３ to 3", "to_port": "example set input"}]`
- outputs：`[{"from_op": "全形數字 ３ to 3", "from_port": "example set output", "to_op": "全形數字 ４ to 4", "to_port": "example set input"}]`

## 11 全形數字 ４ to 4
- class：`replace`；activated：true；compatibility：`12.1.001`
- parameters：`{"attribute_filter_type": "subset", "attribute": "", "attributes": "|Clean_居住地址|Clean_戶籍地址|", "use_except_expression": "false", "value_type": "nominal", "use_value_type_exception": "false", "except_value_type": "file_path", "block_type": "single_value", "use_block_type_exception": "false", "except_block_type": "single_value", "invert_selection": "false", "include_special_attributes": "false", "replace_what": "４", "replace_by": "4"}`
- lists：`{}`
- inputs：`[{"from_op": "全形數字 ３ to 3", "from_port": "example set output", "to_op": "全形數字 ４ to 4", "to_port": "example set input"}]`
- outputs：`[{"from_op": "全形數字 ４ to 4", "from_port": "example set output", "to_op": "全形數字 ５ to 5", "to_port": "example set input"}]`

## 12 全形數字 ５ to 5
- class：`replace`；activated：true；compatibility：`12.1.001`
- parameters：`{"attribute_filter_type": "subset", "attribute": "", "attributes": "|Clean_居住地址|Clean_戶籍地址|", "use_except_expression": "false", "value_type": "nominal", "use_value_type_exception": "false", "except_value_type": "file_path", "block_type": "single_value", "use_block_type_exception": "false", "except_block_type": "single_value", "invert_selection": "false", "include_special_attributes": "false", "replace_what": "５", "replace_by": "5"}`
- lists：`{}`
- inputs：`[{"from_op": "全形數字 ４ to 4", "from_port": "example set output", "to_op": "全形數字 ５ to 5", "to_port": "example set input"}]`
- outputs：`[{"from_op": "全形數字 ５ to 5", "from_port": "example set output", "to_op": "全形數字 ６ to 6", "to_port": "example set input"}]`

## 13 全形數字 ６ to 6
- class：`replace`；activated：true；compatibility：`12.1.001`
- parameters：`{"attribute_filter_type": "subset", "attribute": "", "attributes": "|Clean_居住地址|Clean_戶籍地址|", "use_except_expression": "false", "value_type": "nominal", "use_value_type_exception": "false", "except_value_type": "file_path", "block_type": "single_value", "use_block_type_exception": "false", "except_block_type": "single_value", "invert_selection": "false", "include_special_attributes": "false", "replace_what": "６", "replace_by": "6"}`
- lists：`{}`
- inputs：`[{"from_op": "全形數字 ５ to 5", "from_port": "example set output", "to_op": "全形數字 ６ to 6", "to_port": "example set input"}]`
- outputs：`[{"from_op": "全形數字 ６ to 6", "from_port": "example set output", "to_op": "全形數字 ７ to 7", "to_port": "example set input"}]`

## 14 全形數字 ７ to 7
- class：`replace`；activated：true；compatibility：`12.1.001`
- parameters：`{"attribute_filter_type": "subset", "attribute": "", "attributes": "|Clean_居住地址|Clean_戶籍地址|", "use_except_expression": "false", "value_type": "nominal", "use_value_type_exception": "false", "except_value_type": "file_path", "block_type": "single_value", "use_block_type_exception": "false", "except_block_type": "single_value", "invert_selection": "false", "include_special_attributes": "false", "replace_what": "７", "replace_by": "7"}`
- lists：`{}`
- inputs：`[{"from_op": "全形數字 ６ to 6", "from_port": "example set output", "to_op": "全形數字 ７ to 7", "to_port": "example set input"}]`
- outputs：`[{"from_op": "全形數字 ７ to 7", "from_port": "example set output", "to_op": "全形數字８ to 8", "to_port": "example set input"}]`

## 15 全形數字８ to 8
- class：`replace`；activated：true；compatibility：`12.1.001`
- parameters：`{"attribute_filter_type": "subset", "attribute": "", "attributes": "|Clean_居住地址|Clean_戶籍地址|", "use_except_expression": "false", "value_type": "nominal", "use_value_type_exception": "false", "except_value_type": "file_path", "block_type": "single_value", "use_block_type_exception": "false", "except_block_type": "single_value", "invert_selection": "false", "include_special_attributes": "false", "replace_what": "８", "replace_by": "8"}`
- lists：`{}`
- inputs：`[{"from_op": "全形數字 ７ to 7", "from_port": "example set output", "to_op": "全形數字８ to 8", "to_port": "example set input"}]`
- outputs：`[{"from_op": "全形數字８ to 8", "from_port": "example set output", "to_op": "全形數字 ９ to 9", "to_port": "example set input"}]`

## 16 全形數字 ９ to 9
- class：`replace`；activated：true；compatibility：`12.1.001`
- parameters：`{"attribute_filter_type": "subset", "attribute": "", "attributes": "|Clean_居住地址|Clean_戶籍地址|", "use_except_expression": "false", "value_type": "nominal", "use_value_type_exception": "false", "except_value_type": "file_path", "block_type": "single_value", "use_block_type_exception": "false", "except_block_type": "single_value", "invert_selection": "false", "include_special_attributes": "false", "replace_what": "９", "replace_by": "9"}`
- lists：`{}`
- inputs：`[{"from_op": "全形數字８ to 8", "from_port": "example set output", "to_op": "全形數字 ９ to 9", "to_port": "example set input"}]`
- outputs：`[{"from_op": "全形數字 ９ to 9", "from_port": "example set output", "to_op": "17 - 抽聯絡電話", "to_port": "example set input"}]`

## 17 17 - 抽聯絡電話
- class：`replace`；activated：true；compatibility：`12.1.001`
- parameters：`{"attribute_filter_type": "single", "attribute": "Clean_連絡電話", "attributes": "", "use_except_expression": "false", "value_type": "nominal", "use_value_type_exception": "false", "except_value_type": "file_path", "block_type": "single_value", "use_block_type_exception": "false", "except_block_type": "single_value", "invert_selection": "false", "include_special_attributes": "false", "replace_what": "^\\s*(04[-\\s]?(?:\\d[-\\s]?){8}(?:\\s*(?:#|\\*|＊|＃|轉|分機)\\s*\\d+)?|09(?:[-\\s]?\\d){8}|9(?:[-\\s]?\\d){8}|4(?:[-\\s]?\\d){8}(?:\\s*(?:#|\\*|＊|＃|轉|分機)\\s*\\d+)?|2(?:[-\\s]?\\d){7}(?:\\s*(?:#|\\*|＊|＃|轉|分機)\\s*\\d+)?).*$", "replace_by": "$1"}`
- lists：`{}`
- inputs：`[{"from_op": "全形數字 ９ to 9", "from_port": "example set output", "to_op": "17 - 抽聯絡電話", "to_port": "example set input"}]`
- outputs：`[{"from_op": "17 - 抽聯絡電話", "from_port": "example set output", "to_op": "18 - 抽手機號碼", "to_port": "example set input"}]`

## 18 18 - 抽手機號碼
- class：`replace`；activated：true；compatibility：`12.1.001`
- parameters：`{"attribute_filter_type": "single", "attribute": "Clean_手機", "attributes": "", "use_except_expression": "false", "value_type": "nominal", "use_value_type_exception": "false", "except_value_type": "file_path", "block_type": "single_value", "use_block_type_exception": "false", "except_block_type": "single_value", "invert_selection": "false", "include_special_attributes": "false", "replace_what": "^\\s*(09(?:[-\\s]?\\d){8}|9(?:[-\\s]?\\d){8}).*$", "replace_by": "$1"}`
- lists：`{}`
- inputs：`[{"from_op": "17 - 抽聯絡電話", "from_port": "example set output", "to_op": "18 - 抽手機號碼", "to_port": "example set input"}]`
- outputs：`[{"from_op": "18 - 抽手機號碼", "from_port": "example set output", "to_op": "19 - 移除手機號碼的『-』", "to_port": "example set input"}]`

## 19 19 - 移除手機號碼的『-』
- class：`replace`；activated：true；compatibility：`12.1.001`
- parameters：`{"attribute_filter_type": "single", "attribute": "Clean_手機", "attributes": "", "use_except_expression": "false", "value_type": "nominal", "use_value_type_exception": "false", "except_value_type": "file_path", "block_type": "single_value", "use_block_type_exception": "false", "except_block_type": "single_value", "invert_selection": "false", "include_special_attributes": "false", "replace_what": "[-\\s]"}`
- lists：`{}`
- inputs：`[{"from_op": "18 - 抽手機號碼", "from_port": "example set output", "to_op": "19 - 移除手機號碼的『-』", "to_port": "example set input"}]`
- outputs：`[{"from_op": "19 - 移除手機號碼的『-』", "from_port": "example set output", "to_op": "20 - 手機號碼缺0補0", "to_port": "example set input"}]`

## 20 20 - 手機號碼缺0補0
- class：`replace`；activated：true；compatibility：`12.1.001`
- parameters：`{"attribute_filter_type": "single", "attribute": "Clean_手機", "attributes": "", "use_except_expression": "false", "value_type": "nominal", "use_value_type_exception": "false", "except_value_type": "file_path", "block_type": "single_value", "use_block_type_exception": "false", "except_block_type": "single_value", "invert_selection": "false", "include_special_attributes": "false", "replace_what": "^(9\\d{8})$", "replace_by": "0$1"}`
- lists：`{}`
- inputs：`[{"from_op": "19 - 移除手機號碼的『-』", "from_port": "example set output", "to_op": "20 - 手機號碼缺0補0", "to_port": "example set input"}]`
- outputs：`[{"from_op": "20 - 手機號碼缺0補0", "from_port": "example set output", "to_op": "21 - 無效電話號碼處理", "to_port": "example set input"}]`

## 21 21 - 無效電話號碼處理
- class：`replace`；activated：true；compatibility：`12.1.001`
- parameters：`{"attribute_filter_type": "single", "attribute": "Clean_手機", "attributes": "", "use_except_expression": "false", "value_type": "nominal", "use_value_type_exception": "false", "except_value_type": "file_path", "block_type": "single_value", "use_block_type_exception": "false", "except_block_type": "single_value", "invert_selection": "false", "include_special_attributes": "false", "replace_what": "^(?!09\\d{8}$).*$"}`
- lists：`{}`
- inputs：`[{"from_op": "20 - 手機號碼缺0補0", "from_port": "example set output", "to_op": "21 - 無效電話號碼處理", "to_port": "example set input"}]`
- outputs：`[{"from_op": "21 - 無效電話號碼處理", "from_port": "example set output", "to_op": "22 - 抽聯絡人姓名", "to_port": "example set input"}]`

## 22 22 - 抽聯絡人姓名
- class：`replace`；activated：true；compatibility：`12.1.001`
- parameters：`{"attribute_filter_type": "single", "attribute": "Extracted_聯絡人姓名", "attributes": "", "use_except_expression": "false", "value_type": "nominal", "use_value_type_exception": "false", "except_value_type": "file_path", "block_type": "single_value", "use_block_type_exception": "false", "except_block_type": "single_value", "invert_selection": "false", "include_special_attributes": "false", "replace_what": "^[（(]?\\s*([^-－–]+?)[-－–].*$", "replace_by": "$1"}`
- lists：`{}`
- inputs：`[{"from_op": "21 - 無效電話號碼處理", "from_port": "example set output", "to_op": "22 - 抽聯絡人姓名", "to_port": "example set input"}]`
- outputs：`[{"from_op": "22 - 抽聯絡人姓名", "from_port": "example set output", "to_op": "22A - 去除多餘括號", "to_port": "example set input"}]`

## 23 22A - 去除多餘括號
- class：`replace`；activated：true；compatibility：`12.1.001`
- parameters：`{"attribute_filter_type": "single", "attribute": "Extracted_聯絡人姓名", "attributes": "", "use_except_expression": "false", "value_type": "nominal", "use_value_type_exception": "false", "except_value_type": "file_path", "block_type": "single_value", "use_block_type_exception": "false", "except_block_type": "single_value", "invert_selection": "false", "include_special_attributes": "false", "replace_what": "[\\(（][^）)]*[\\)）]"}`
- lists：`{}`
- inputs：`[{"from_op": "22 - 抽聯絡人姓名", "from_port": "example set output", "to_op": "22A - 去除多餘括號", "to_port": "example set input"}]`
- outputs：`[{"from_op": "22A - 去除多餘括號", "from_port": "example set output", "to_op": "22B -整理無效字元", "to_port": "example set input"}]`

## 24 22B -整理無效字元
- class：`replace`；activated：true；compatibility：`12.1.001`
- parameters：`{"attribute_filter_type": "single", "attribute": "Extracted_聯絡人姓名", "attributes": "", "use_except_expression": "false", "value_type": "nominal", "use_value_type_exception": "false", "except_value_type": "file_path", "block_type": "single_value", "use_block_type_exception": "false", "except_block_type": "single_value", "invert_selection": "false", "include_special_attributes": "false", "replace_what": "^[^\\p{L}\\p{N}]$"}`
- lists：`{}`
- inputs：`[{"from_op": "22A - 去除多餘括號", "from_port": "example set output", "to_op": "22B -整理無效字元", "to_port": "example set input"}]`
- outputs：`[{"from_op": "22B -整理無效字元", "from_port": "example set output", "to_op": "23 - Trim 聯絡人姓名", "to_port": "example set input"}]`

## 25 23 - Trim 聯絡人姓名
- class：`replace`；activated：true；compatibility：`12.1.001`
- parameters：`{"attribute_filter_type": "single", "attribute": "Extracted_聯絡人姓名", "attributes": "", "use_except_expression": "false", "value_type": "nominal", "use_value_type_exception": "false", "except_value_type": "file_path", "block_type": "single_value", "use_block_type_exception": "false", "except_block_type": "single_value", "invert_selection": "false", "include_special_attributes": "false", "replace_what": "^\\s+|\\s+$"}`
- lists：`{}`
- inputs：`[{"from_op": "22B -整理無效字元", "from_port": "example set output", "to_op": "23 - Trim 聯絡人姓名", "to_port": "example set input"}]`
- outputs：`[{"from_op": "23 - Trim 聯絡人姓名", "from_port": "example set output", "to_op": "24 - 無效聯絡人姓名處理", "to_port": "example set input"}]`

## 26 24 - 無效聯絡人姓名處理
- class：`replace`；activated：true；compatibility：`12.1.001`
- parameters：`{"attribute_filter_type": "single", "attribute": "Extracted_聯絡人姓名", "attributes": "", "use_except_expression": "false", "value_type": "nominal", "use_value_type_exception": "false", "except_value_type": "file_path", "block_type": "single_value", "use_block_type_exception": "false", "except_block_type": "single_value", "invert_selection": "false", "include_special_attributes": "false", "replace_what": "^(?:\\.|無|未知)$"}`
- lists：`{}`
- inputs：`[{"from_op": "23 - Trim 聯絡人姓名", "from_port": "example set output", "to_op": "24 - 無效聯絡人姓名處理", "to_port": "example set input"}]`
- outputs：`[{"from_op": "24 - 無效聯絡人姓名處理", "from_port": "example set output", "to_op": "25 - 聯絡人電話號碼規則", "to_port": "example set input"}]`

## 27 25 - 聯絡人電話號碼規則
- class：`replace`；activated：true；compatibility：`12.1.001`
- parameters：`{"attribute_filter_type": "single", "attribute": "Extracted_聯絡人電話", "attributes": "", "use_except_expression": "false", "value_type": "nominal", "use_value_type_exception": "false", "except_value_type": "file_path", "block_type": "single_value", "use_block_type_exception": "false", "except_block_type": "single_value", "invert_selection": "false", "include_special_attributes": "false", "replace_what": "^[（(]?\\s*[^-－–]+[-－–]\\s*(04[-\\s]?(?:\\d[-\\s]?){8}(?:\\s*(?:#|\\*|＊|＃|轉|分機)\\s*\\d+)?|09(?:[-\\s]?\\d){8}|9(?:[-\\s]?\\d){8}|4(?:[-\\s]?\\d){8}(?:\\s*(?:#|\\*|＊|＃|轉|分機)\\s*\\d+)?|2(?:[-\\s]?\\d){7}(?:\\s*(?:#|\\*|＊|＃|轉|分機)\\s*\\d+)?).*$", "replace_by": "$1"}`
- lists：`{}`
- inputs：`[{"from_op": "24 - 無效聯絡人姓名處理", "from_port": "example set output", "to_op": "25 - 聯絡人電話號碼規則", "to_port": "example set input"}]`
- outputs：`[{"from_op": "25 - 聯絡人電話號碼規則", "from_port": "example set output", "to_op": "26 - 其他區碼時改抓第一支 09", "to_port": "example set input"}]`

## 28 26 - 其他區碼時改抓第一支 09
- class：`replace`；activated：true；compatibility：`12.1.001`
- parameters：`{"attribute_filter_type": "single", "attribute": "Extracted_聯絡人電話", "attributes": "", "use_except_expression": "false", "value_type": "nominal", "use_value_type_exception": "false", "except_value_type": "file_path", "block_type": "single_value", "use_block_type_exception": "false", "except_block_type": "single_value", "invert_selection": "false", "include_special_attributes": "false", "replace_what": "^.*?(09(?:[-\\s]?\\d){8}).*$", "replace_by": "$1"}`
- lists：`{}`
- inputs：`[{"from_op": "25 - 聯絡人電話號碼規則", "from_port": "example set output", "to_op": "26 - 其他區碼時改抓第一支 09", "to_port": "example set input"}]`
- outputs：`[{"from_op": "26 - 其他區碼時改抓第一支 09", "from_port": "example set output", "to_op": "27 - 無效抽取聯絡人電話轉空白", "to_port": "example set input"}]`

## 29 27 - 無效抽取聯絡人電話轉空白
- class：`replace`；activated：true；compatibility：`12.1.001`
- parameters：`{"attribute_filter_type": "single", "attribute": "Extracted_聯絡人電話", "attributes": "", "use_except_expression": "false", "value_type": "nominal", "use_value_type_exception": "false", "except_value_type": "file_path", "block_type": "single_value", "use_block_type_exception": "false", "except_block_type": "single_value", "invert_selection": "false", "include_special_attributes": "false", "replace_what": "^[^0-9].*$"}`
- lists：`{}`
- inputs：`[{"from_op": "26 - 其他區碼時改抓第一支 09", "from_port": "example set output", "to_op": "27 - 無效抽取聯絡人電話轉空白", "to_port": "example set input"}]`
- outputs：`[{"from_op": "27 - 無效抽取聯絡人電話轉空白", "from_port": "example set output", "to_op": "28 - 建立聯絡人清洗欄位", "to_port": "example set input"}]`

## 30 28 - 建立聯絡人清洗欄位
- class：`generate_attributes`；activated：true；compatibility：`12.1.001`
- parameters：`{"keep_all": "true"}`
- lists：`{"function_descriptions": [{"key": "Clean_聯絡人姓名", "value": "[Extracted_聯絡人姓名]"}, {"key": "Clean_聯絡人電話", "value": "[Extracted_聯絡人電話]"}]}`
- inputs：`[{"from_op": "27 - 無效抽取聯絡人電話轉空白", "from_port": "example set output", "to_op": "28 - 建立聯絡人清洗欄位", "to_port": "example set input"}]`
- outputs：`[{"from_op": "28 - 建立聯絡人清洗欄位", "from_port": "example set output", "to_op": "29 - 分機符號統一為 #", "to_port": "example set input"}]`

## 31 29 - 分機符號統一為 #
- class：`replace`；activated：true；compatibility：`12.1.001`
- parameters：`{"attribute_filter_type": "subset", "attribute": "", "attributes": "|Clean_連絡電話|Clean_聯絡人電話|", "use_except_expression": "false", "value_type": "nominal", "use_value_type_exception": "false", "except_value_type": "file_path", "block_type": "single_value", "use_block_type_exception": "false", "except_block_type": "single_value", "invert_selection": "false", "include_special_attributes": "false", "replace_what": "(?:分機|轉|\\*|＊|＃)", "replace_by": "#"}`
- lists：`{}`
- inputs：`[{"from_op": "28 - 建立聯絡人清洗欄位", "from_port": "example set output", "to_op": "29 - 分機符號統一為 #", "to_port": "example set input"}]`
- outputs：`[{"from_op": "29 - 分機符號統一為 #", "from_port": "example set output", "to_op": "30 - 電話移除連字號與空白", "to_port": "example set input"}]`

## 32 30 - 電話移除連字號與空白
- class：`replace`；activated：true；compatibility：`12.1.001`
- parameters：`{"attribute_filter_type": "subset", "attribute": "", "attributes": "|Clean_連絡電話|Clean_聯絡人電話|", "use_except_expression": "false", "value_type": "nominal", "use_value_type_exception": "false", "except_value_type": "file_path", "block_type": "single_value", "use_block_type_exception": "false", "except_block_type": "single_value", "invert_selection": "false", "include_special_attributes": "false", "replace_what": "[-\\s]"}`
- lists：`{}`
- inputs：`[{"from_op": "29 - 分機符號統一為 #", "from_port": "example set output", "to_op": "30 - 電話移除連字號與空白", "to_port": "example set input"}]`
- outputs：`[{"from_op": "30 - 電話移除連字號與空白", "from_port": "example set output", "to_op": "31 - Format 04 市話", "to_port": "example set input"}]`

## 33 31 - Format 04 市話
- class：`replace`；activated：true；compatibility：`12.1.001`
- parameters：`{"attribute_filter_type": "subset", "attribute": "", "attributes": "|Clean_連絡電話|Clean_聯絡人電話|", "use_except_expression": "false", "value_type": "nominal", "use_value_type_exception": "false", "except_value_type": "file_path", "block_type": "single_value", "use_block_type_exception": "false", "except_block_type": "single_value", "invert_selection": "false", "include_special_attributes": "false", "replace_what": "^04(\\d{8})(#\\d+)?$", "replace_by": "04-$1$2"}`
- lists：`{}`
- inputs：`[{"from_op": "30 - 電話移除連字號與空白", "from_port": "example set output", "to_op": "31 - Format 04 市話", "to_port": "example set input"}]`
- outputs：`[{"from_op": "31 - Format 04 市話", "from_port": "example set output", "to_op": "32 - 市話號碼缺0補0", "to_port": "example set input"}]`

## 34 32 - 市話號碼缺0補0
- class：`replace`；activated：true；compatibility：`12.1.001`
- parameters：`{"attribute_filter_type": "subset", "attribute": "", "attributes": "|Clean_連絡電話|Clean_聯絡人電話|", "use_except_expression": "false", "value_type": "nominal", "use_value_type_exception": "false", "except_value_type": "file_path", "block_type": "single_value", "use_block_type_exception": "false", "except_block_type": "single_value", "invert_selection": "false", "include_special_attributes": "false", "replace_what": "^4(\\d{8})(#\\d+)?$", "replace_by": "04-$1$2"}`
- lists：`{}`
- inputs：`[{"from_op": "31 - Format 04 市話", "from_port": "example set output", "to_op": "32 - 市話號碼缺0補0", "to_port": "example set input"}]`
- outputs：`[{"from_op": "32 - 市話號碼缺0補0", "from_port": "example set output", "to_op": "33 - 8 碼台中市話補 04", "to_port": "example set input"}]`

## 35 33 - 8 碼台中市話補 04
- class：`replace`；activated：true；compatibility：`12.1.001`
- parameters：`{"attribute_filter_type": "subset", "attribute": "", "attributes": "|Clean_連絡電話|Clean_聯絡人電話|", "use_except_expression": "false", "value_type": "nominal", "use_value_type_exception": "false", "except_value_type": "file_path", "block_type": "single_value", "use_block_type_exception": "false", "except_block_type": "single_value", "invert_selection": "false", "include_special_attributes": "false", "replace_what": "^(2\\d{7})(#\\d+)?$", "replace_by": "04-$1$2"}`
- lists：`{}`
- inputs：`[{"from_op": "32 - 市話號碼缺0補0", "from_port": "example set output", "to_op": "33 - 8 碼台中市話補 04", "to_port": "example set input"}]`
- outputs：`[{"from_op": "33 - 8 碼台中市話補 04", "from_port": "example set output", "to_op": "34 - 手機號碼缺0補0", "to_port": "example set input"}]`

## 36 34 - 手機號碼缺0補0
- class：`replace`；activated：true；compatibility：`12.1.001`
- parameters：`{"attribute_filter_type": "subset", "attribute": "", "attributes": "|Clean_連絡電話|Clean_聯絡人電話|", "use_except_expression": "false", "value_type": "nominal", "use_value_type_exception": "false", "except_value_type": "file_path", "block_type": "single_value", "use_block_type_exception": "false", "except_block_type": "single_value", "invert_selection": "false", "include_special_attributes": "false", "replace_what": "^(9\\d{8})$", "replace_by": "0$1"}`
- lists：`{}`
- inputs：`[{"from_op": "33 - 8 碼台中市話補 04", "from_port": "example set output", "to_op": "34 - 手機號碼缺0補0", "to_port": "example set input"}]`
- outputs：`[{"from_op": "34 - 手機號碼缺0補0", "from_port": "example set output", "to_op": "35 - 無效聯絡電話處理", "to_port": "example set input"}]`

## 37 35 - 無效聯絡電話處理
- class：`replace`；activated：true；compatibility：`12.1.001`
- parameters：`{"attribute_filter_type": "subset", "attribute": "", "attributes": "|Clean_連絡電話|Clean_聯絡人電話|", "use_except_expression": "false", "value_type": "nominal", "use_value_type_exception": "false", "except_value_type": "file_path", "block_type": "single_value", "use_block_type_exception": "false", "except_block_type": "single_value", "invert_selection": "false", "include_special_attributes": "false", "replace_what": "^(?!04-\\d{8}(?:#\\d+)?$|09\\d{8}$).*$"}`
- lists：`{}`
- inputs：`[{"from_op": "34 - 手機號碼缺0補0", "from_port": "example set output", "to_op": "35 - 無效聯絡電話處理", "to_port": "example set input"}]`
- outputs：`[{"from_op": "35 - 無效聯絡電話處理", "from_port": "example set output", "to_op": "36 - 聯絡人姓名去空白", "to_port": "example set input"}]`

## 38 36 - 聯絡人姓名去空白
- class：`replace`；activated：true；compatibility：`12.1.001`
- parameters：`{"attribute_filter_type": "single", "attribute": "Clean_聯絡人姓名", "attributes": "", "use_except_expression": "false", "value_type": "nominal", "use_value_type_exception": "false", "except_value_type": "file_path", "block_type": "single_value", "use_block_type_exception": "false", "except_block_type": "single_value", "invert_selection": "false", "include_special_attributes": "false", "replace_what": "^\\s+|\\s+$"}`
- lists：`{}`
- inputs：`[{"from_op": "35 - 無效聯絡電話處理", "from_port": "example set output", "to_op": "36 - 聯絡人姓名去空白", "to_port": "example set input"}]`
- outputs：`[{"from_op": "36 - 聯絡人姓名去空白", "from_port": "example set output", "to_op": "37 - 無效姓名轉空白", "to_port": "example set input"}]`

## 39 37 - 無效姓名轉空白
- class：`replace`；activated：true；compatibility：`12.1.001`
- parameters：`{"attribute_filter_type": "single", "attribute": "Clean_聯絡人姓名", "attributes": "", "use_except_expression": "false", "value_type": "nominal", "use_value_type_exception": "false", "except_value_type": "file_path", "block_type": "single_value", "use_block_type_exception": "false", "except_block_type": "single_value", "invert_selection": "false", "include_special_attributes": "false", "replace_what": "^(?:\\.|無|未知)$"}`
- lists：`{}`
- inputs：`[{"from_op": "36 - 聯絡人姓名去空白", "from_port": "example set output", "to_op": "37 - 無效姓名轉空白", "to_port": "example set input"}]`
- outputs：`[{"from_op": "37 - 無效姓名轉空白", "from_port": "example set output", "to_op": "37B -重新排列欄位", "to_port": "example set input"}]`

## 40 37B -重新排列欄位
- class：`order_attributes`；activated：true；compatibility：`12.1.001`
- parameters：`{"sort_mode": "user specified", "attribute_ordering": "個案姓名|Clean_個案姓名|性別|Clean_性別|區別|Clean_區別|里別|Clean_里別|身分證字號|Clean_身分證字號|出生日期|Clean_出生日期|連絡電話|Clean_連絡電話|手機|Clean_手機|居住地址|Clean_居住地址|戶籍地址|Clean_戶籍地址|聯絡人|Extracted_聯絡人姓名|Clean_聯絡人姓名|Extracted_聯絡人電話|Clean_聯絡人電話", "use_regular_expressions": "false", "handle_unmatched": "append", "sort_direction": "ascending"}`
- lists：`{}`
- inputs：`[{"from_op": "37 - 無效姓名轉空白", "from_port": "example set output", "to_op": "37B -重新排列欄位", "to_port": "example set input"}]`
- outputs：`[{"from_op": "37B -重新排列欄位", "from_port": "example set output", "to_op": "38 - Split Output", "to_port": "input"}]`

## 41 38 - Split Output
- class：`multiply`；activated：true；compatibility：`12.1.001`
- parameters：`{}`
- lists：`{}`
- inputs：`[{"from_op": "37B -重新排列欄位", "from_port": "example set output", "to_op": "38 - Split Output", "to_port": "input"}]`
- outputs：`[{"from_op": "38 - Split Output", "from_port": "output 1", "to_op": "39 - 轉換成xlsx格式", "to_port": "input"}, {"from_op": "38 - Split Output", "from_port": "output 2", "to_port": "result 1"}]`

## 42 39 - 轉換成xlsx格式
- class：`write_excel`；activated：true；compatibility：`12.1.001`
- parameters：`{"excel_file": "[已遮蔽本機路徑]", "file_format": "xlsx", "sheet_name": "RapidMiner Data", "date_format": "yyyy-MM-dd HH:mm:ss", "number_format": "#.0", "encoding": "SYSTEM"}`
- lists：`{}`
- inputs：`[{"from_op": "38 - Split Output", "from_port": "output 1", "to_op": "39 - 轉換成xlsx格式", "to_port": "input"}]`
- outputs：`[{"from_op": "39 - 轉換成xlsx格式", "from_port": "file", "to_op": "Multiply", "to_port": "input"}]`

## 43 Multiply
- class：`multiply`；activated：true；compatibility：`12.1.001`
- parameters：`{}`
- lists：`{}`
- inputs：`[{"from_op": "39 - 轉換成xlsx格式", "from_port": "file", "to_op": "Multiply", "to_port": "input"}]`
- outputs：`[{"from_op": "Multiply", "from_port": "output 1", "to_port": "result 2"}, {"from_op": "Multiply", "from_port": "output 2", "to_op": "Write File", "to_port": "file"}]`

## 44 Write File
- class：`write_file`；activated：true；compatibility：`12.1.001`
- parameters：`{"resource_type": "file", "filename": "[已遮蔽本機路徑]", "mime_type": "application/octet-stream"}`
- lists：`{}`
- inputs：`[{"from_op": "Multiply", "from_port": "output 2", "to_op": "Write File", "to_port": "file"}]`
- outputs：`[]`
