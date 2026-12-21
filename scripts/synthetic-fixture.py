#!/usr/bin/env python3
"""Generate only invented input data for future RapidMiner parity testing."""
from pathlib import Path
from openpyxl import Workbook
out = Path(__file__).resolve().parent.parent / 'fixtures' / 'synthetic-input.xlsx'
book=Workbook(); sheet=book.active; sheet.title='虛構測試資料'
sheet.append(['個案姓名','性別','區別','里別','身分證字號','出生日期','連絡電話','手機','居住地址','戶籍地址','聯絡人','額外欄位'])
sheet.append([' 測試甲 ','未知','測試區','測試里','TEST000001',1150101,'423456789轉12','912-345-678','測試路１２３號','測試路５號','測試乙-0912-345-678','虛構'])
sheet.append(['無','女','測試區','測試里','TEST000002',None,'02-12345678','無','０號',None,'測試丙-02-12345678 0912 345 678','虛構'])
book.save(out)
print('已產生虛構測試 XLSX：',out)
