# E. Attachments

How to read this table: [requests.md](../requests.md). 102 requests.

| | Request | Skill | Way | Found | Run |
|---|---|---|---|---|---|
| E1 | 안나가 보낸 계약서 PDF 읽어줘 (read the contract PDF that Anna emailed) | `mail-attachments` | findMail hasAttachment, readAttachment | 1 | ✅ |
| E2 | save all invoices of this month | `mail-attachments` | findMail, readMessages, readAttachment | 1 | ✅ |
| E3 | 첨부된 엑셀에 뭐가 들어 있어? (what is in the Excel file attached to the email) | `mail-attachments` | readAttachment path | 1 | ✅ |
| E4 | 메일로 온 사진들 폴더에 모아줘 (save the photos I got by email into a folder) | `mail-attachments` | findMail, readAttachment | 1 | ✅ |
| E5 | 두 계약서 버전 차이 알려줘 (compare the two contract versions attached to emails) | `mail-attachments` | readAttachment twice | 1 | ✅ |
| E6 | 첨부파일이 여러 개인데 견적서만 열어줘 (open only the quote among the attachments of the email) | `mail-attachments` | readAttachment name | 1 | ✅ |
| E7 | 첨부된 일정 파일 내용 알려줘 (what does the calendar file attached to the email say) | `mail-attachments` | readAttachment text | 1 | ✅ |
| E8 | 첨부파일 있는 메일을 첨부까지 그대로 전달해줘 (forward the email with its attachments) | `mail-attachments` | prepareDraft forward | 2 | ✅ |
| E9 | 첨부파일 열어줘 (open the attachment of this email) | `mail-attachments` | `F att n=1 > A` | 1 | ✅ |
| E10 | 이 메일에 첨부 뭐 있어? (what is attached to this email) | `mail-attachments` | `F att n=1 > PARTS` | 1 | ✅ |
| E11 | 첨부파일 저장해줘 (save the email attachment) | `mail-attachments` | `F att n=1 > A` | 1 | ✅ |
| E12 | 첨부 다운로드 폴더에 (put the email attachment into my downloads folder) | `mail-attachments` | `F att n=1 > A > X:files` | 1 | 🟡 |
| E13 | 바탕화면에 저장해줘 첨부 (save the email attachment to my desktop) | `mail-attachments` | `F att n=1 > A > X:files` | 1 | 🟡 |
| E14 | 첨부 전부 저장 (save all attachments of this email) | `mail-attachments` | `F att n=1 > PARTS > A` | 1 | ✅ |
| E15 | 샘이 보낸 파일 다 모아줘 (collect every file Sam emailed me) | `mail-attachments` | `F att from=$person n=50 > A` | 1 | ✅· |
| E16 | 이 메일 첨부 요약해줘 (summarize the attachment of this email) | `mail-attachments` | `F att n=1 > A` | 1 | ✅ |
| E17 | 계약서 첨부에서 해지 조항 찾아줘 (find the termination clause in the contract attached to the email) | `mail-attachments` | `F att w=contract n=1 > A` | 1 | ✅ |
| E18 | 계약 기간이 언제까지래? 첨부 봐줘 (until when does the contract run, look at the email attachment) | `mail-attachments` | `F att w=contract n=1 > A` | 1 | ✅ |
| E19 | 첨부된 PDF 몇 페이지야 (how many pages has the PDF attached to the email) | `mail-attachments` | `F att w=pdf n=1 > A` | 1 | ✅ |
| E20 | PDF 번역해줘 메일에 온 거 (translate the PDF that came by email) | `mail-attachments` | `F att w=pdf n=1 > A` | 1 | ✅ |
| E21 | 첨부된 견적서 금액 얼마야 (what is the amount of the quote attached to the email) | `mail-attachments` | `F att w=quote n=1 > A` | 1 | ✅ |
| E22 | 청구서 PDF에서 계좌번호 알려줘 (get the bank account number from the invoice PDF in the email) | `mail-attachments` | `F att w=invoice n=1 > A` | 1 | ✅ |
| E23 | 영수증 PDF들 한 폴더에 (put the receipt PDFs from my email into one folder) | `mail-attachments` | `F att w=receipt n=50 > A > X:files` | 1 | 🟡 |
| E24 | 작년 영수증 첨부 전부 받아줘 (download all receipt attachments of last year's emails) | `mail-attachments` | `F att w=receipt after=2025-01-01 before=2026-01-01 n=50 > A` | 1 | ✅ |
| E25 | 이번 달 세금계산서 파일 다 저장 (save all tax invoice files emailed this month) | `mail-attachments` | `F att w=세금계산서 after=-30d > A` | 1 | ✅· |
| E26 | 파일 이름을 날짜_회사로 바꿔서 저장 (save the email attachments named by date and company) | `mail-attachments` | `F att n=5 > A > X:files` | 1 | 🟡 |
| E27 | 월별 폴더로 나눠서 저장해줘 (save the email attachments into a folder per month) | `mail-attachments` | `F att n=20 > A > X:files` | 1 | 🟡 |
| E28 | 첨부 엑셀 합계 맞는지 봐줘 (check the total in the Excel file attached to the email) | `mail-attachments` | `F att w=xlsx n=1 > A` | 1 | ✅· |
| E29 | 엑셀 첨부 시트로 열어줘 (open the Excel attachment of the email as a spreadsheet) | `mail-attachments`, `mail-to-work` | `F att w=xlsx n=1 > A > X:sheet` | 1 | 🟡· |
| E30 | CSV 첨부 몇 줄이야 (how many rows has the CSV attached to the email) | `mail-attachments` | `F att w=csv n=1 > A` | 1 | ✅ |
| E31 | 워드 파일 내용 알려줘 (tell me what the Word file attached to the email says) | `mail-attachments` | `F att w=docx n=1 > A` | 1 | ✅ |
| E32 | 첨부된 발표자료 요점 (the main points of the slides attached to the email) | `mail-attachments` | `F att w=pptx n=1 > A` | 1 | ✅· |
| E33 | 압축 파일 풀어줘 메일에 온 거 (unpack the zip file that came by email) | `mail-attachments` | `F att w=zip n=1 > A > X:files` | 1 | 🟡 |
| E34 | 비밀번호 걸린 PDF야. 비번은 메일에 있어 (the attached PDF is locked, the password is in the email) | `mail-attachments` | `F att w=password n=1 r=1 > A` | 1 | ✅ |
| E35 | 첨부된 사진 보여줘 (show me the photo attached to the email) | `mail-attachments` | `F att w=image n=1 > A` | 1 | ✅ |
| E36 | 사진에 뭐가 적혀 있어? 첨부 (what is written in the picture attached to the email) | `mail-attachments` | `F att w=jpg n=1 > A` | 1 | ✅ |
| E37 | 스캔한 서류야. 읽을 수 있어? (the email attachment is a scanned paper, can you read it) | `mail-attachments` | `F att w=scan n=1 > A` | 1 | ✅ |
| E38 | 영수증 사진에서 금액 뽑아줘 (get the amount from the receipt photo in the email) | `mail-attachments` | `F att w=receipt n=1 > A` | 1 | ✅ |
| E39 | 로고 파일 받아서 폴더에 넣어줘 (get the logo file from the email and put it into the folder) | `mail-attachments` | `F att w=logo n=1 > A > X:files` | 1 | 🟡 |
| E40 | 음성 파일 첨부됐는데 들을 수 있어? (an audio file is attached to the email, can you listen to it) | `mail-attachments` | `F att w=mp3 n=1 > A` | 1 | ✅ |
| E41 | 캘린더 초대 언제야? 첨부 (when is the calendar invitation attached to the email) | `mail-attachments` | `F att w=invite n=1 > A` | 1 | ✅ |
| E42 | 초대장 일정 달력에 넣어줘 (put the emailed invitation into my calendar) | `mail-attachments`, `mail-to-work` | `F att w=invite n=1 > A > X:calendar` | 1 | 🟡 |
| E43 | 명함 파일 vcf 열어줘 (open the vcf contact card attached to the email) | `mail-attachments` | `F att w=vcf n=1 > A` | 1 | ✅· |
| E44 | 이력서 읽고 경력 요약 (read the resume attached to the email and summarize it) | `mail-attachments` | `F att w=resume n=1 > A` | 1 | ✅ |
| E45 | 이력서 세 개 비교해줘 (compare three resumes attached to emails) | `mail-attachments` | `F att w=resume n=3 > A` | 2 | ✅ |
| E46 | 견적서 세 개 중에 제일 싼 데 어디야 (which of the three quotes attached to my emails is the cheapest) | `mail-attachments` | `F att w=quote n=3 > A` | 2 | ✅ |
| E47 | 계약서 초안하고 최종본 뭐가 달라졌어 (what changed between the draft and the final contract in the emails) | `mail-attachments` | `F att w=contract n=2 > A` | 3 | ✅ |
| E48 | 첨부 계약서에 서명란 비어 있나 (is the signature line empty in the contract attached to the email) | `mail-attachments` | `F att w=contract n=1 > A` | 1 | ✅ |
| E49 | 지난번 첨부하고 같은 파일이야? (is it the same file as the one attached last time) | `mail-attachments` | `F att n=2 > A` | 2 | ✅ |
| E50 | 최신 버전 첨부 어느 메일이야 (which email has the newest version of the attachment) | `mail-attachments`, `find-email` | `F att n=10` | 1 | ✅ |
| E51 | 첨부 다시 받아줘. 안 열려 (download the email attachment again, it does not open) | `mail-attachments`, `mail-trouble` | `F att n=1 > A` | 1 | ✅ |
| E52 | 첨부파일이 깨져서 나와 (the email attachment is broken) | `mail-attachments`, `mail-trouble` | `F att n=1 > A` | 1 | ✅ |
| E53 | winmail.dat가 뭐야? 열어줘 (what is this winmail.dat in the email, open it) | `mail-attachments` | `F att w=winmail n=1 > A` | 2 | ✅· |
| E54 | 첨부에 바이러스 있어? (does the email attachment have a virus) | `mail-attachments`, `mail-trouble` | `F att n=1 > PARTS` | 1 | ✅ |
| E55 | 이 첨부 열어도 안전해? (is it safe to open this email attachment) | `mail-attachments`, `mail-trouble` | `F att n=1 > PARTS` | 1 | ✅ |
| E56 | 첨부가 없는데? 있다고 써 있는데 (the email says attached but there is no attachment) | `mail-attachments`, `mail-trouble` | `F n=1 r=1` | 1 | ✅ |
| E57 | 첨부 말고 링크로 준 파일도 받아줘 (also get the files they sent as a link in the email) | `mail-attachments` | `F att n=1 > R links > X:web` | 1 | 🟡 |
| E58 | 큰 파일 링크 만료됐나 봐줘 (has the download link in the email expired) | `mail-attachments` | `F w=download n=1 > R links > X:web` | 1 | 🟡 |
| E59 | 첨부한 거 샘한테도 보내줘 (send the email attachment to Sam too) | `mail-attachments`, `compose-email` | `F att n=1 > D forward` | 1 | 📝 |
| E60 | 첨부만 떼서 새 메일로 보내줘 (put only the attachment into a new email) | `mail-attachments`, `compose-email` | `F att n=1 > D new att` | 1 | 📝 |
| E61 | 첨부 두 개 중에 PDF만 전달해줘 (forward only the PDF of the two email attachments) | `mail-attachments`, `compose-email` | `F att n=1 > D new att` | 1 | 📝 |
| E62 | 받은 첨부 수정해서 돌려보내줘 (change the attachment I got and email it back) | `mail-attachments`, `compose-email`, `mail-to-work` | `F att n=1 > A > D reply files` | 1 | 🟡 |
| E63 | 서식 채워서 답장해줘 (fill in the form attached to the email and reply with it) | `mail-attachments`, `compose-email`, `mail-to-work` | `F att n=1 > A > D reply files` | 2 | 🟡 |
| E64 | 첨부 용량 큰 순서로 보여줘 (show email attachments by size) | `mail-attachments`, `find-email` | `SV q='larger:3M has:attachment'` | 1 | ✅ |
| E65 | 첨부가 저장 공간 얼마나 차지해? (how much space do my email attachments take) | `mail-attachments`, `mail-cleanup` | `NO` | 1 | ⛔ |
| E66 | 첨부만 지우고 메일은 남겨줘 (delete only the attachment and keep the email) | `mail-attachments`, `mail-cleanup` | `NO` | 1 | ⛔ |
| E67 | 사진 첨부 온 거 갤러리로 보여줘 (show the photos from my emails as a gallery) | `mail-attachments` | `F att w=image n=20 > A` | 1 | ✅ |
| E68 | 작년에 안나가 준 디자인 파일 (the design file Anna emailed last year) | `mail-attachments`, `find-email` | `F att from=$person before=-300d > A` | 3 | ✅· |
| E69 | open the invoice from Acme (open the invoice attached to the email from Acme) | `mail-attachments` | `F att from=$company n=1 > A` | 1 | ✅· |
| E70 | what's the total on the attached invoice? (what is the total on the invoice attached to the email) | `mail-attachments` | `F att w=invoice n=1 > A` | 1 | ✅ |
| E71 | extract the table from the attached PDF (extract the table from the PDF attached to the email) | `mail-attachments`, `mail-to-work` | `F att w=pdf n=1 > A` | 1 | ✅ |
| E72 | turn the attached spreadsheet into a summary (turn the spreadsheet attached to the email into a summary) | `mail-attachments` | `F att w=xlsx n=1 > A` | 2 | ✅· |
| E73 | download everything from the last five emails with files (download every attachment from the last five emails that have files) | `mail-attachments` | `F att n=5 > A` | 1 | ✅ |
| E74 | save Anna's photos to the project folder (save the photos Anna emailed to the project folder) | `mail-attachments` | `F att from=$person > A > X:files` | 1 | 🟡· |
| E75 | does the contract mention a penalty? (does the contract attached to the email mention a penalty) | `mail-attachments` | `F att w=contract n=1 > A` | 1 | ✅ |
| E76 | read the terms in the attachment and flag problems (read the terms in the email attachment and point out problems) | `mail-attachments` | `F att w=terms n=1 > A` | 1 | ✅ |
| E77 | which of these quotes includes shipping? (which of the quotes attached to my emails includes shipping) | `mail-attachments` | `F att w=quote n=3 > A` | 1 | ✅ |
| E78 | open the ticket PDF and tell me the gate (open the ticket PDF from the email and tell me the gate) | `mail-attachments` | `F att w=ticket n=1 > A` | 2 | ✅ |
| E79 | 탑승권 첨부 열어줘 (open the boarding pass attached to the email) | `mail-attachments` | `F att w=boarding n=1 > A` | 1 | ✅ |
| E80 | QR 코드 첨부 있어? (is there a QR code attached to the email) | `mail-attachments` | `F att w=qr n=1 > A` | 1 | ✅ |
| E81 | 첨부된 json 파일 분석해줘 (analyze the json file attached to the email) | `mail-attachments` | `F att w=json n=1 > A` | 1 | ✅ |
| E82 | 로그 파일 첨부 보고 원인 찾아줘 (read the log file attached to the email and find the cause) | `mail-attachments` | `F att w=log n=1 > A` | 1 | ✅ |
| E83 | 첨부된 소스 코드 검토해줘 (review the source code attached to the email) | `mail-attachments` | `F att w=code n=1 > A` | 1 | ✅ |
| E84 | 보고서 첨부 읽고 틀린 숫자 찾아줘 (read the report attached to the email and find wrong numbers) | `mail-attachments` | `F att w=report n=1 > A` | 1 | ✅ |
| E85 | 첨부 두 개 표를 하나로 합쳐줘 (merge the tables of two email attachments) | `mail-attachments`, `mail-to-work` | `F att w=xlsx n=2 > A > X:sheet` | 1 | 🟡· |
| E86 | 첨부 내용으로 문서 만들어줘 (make a document from the email attachment) | `mail-attachments`, `mail-to-work` | `F att n=1 > A > X:docs` | 1 | 🟡 |
| E87 | 첨부에 있는 연락처 정리 (list the contacts in the email attachment) | `mail-attachments`, `mail-to-work` | `F att n=1 > A` | 1 | ✅ |
| E88 | 회의록 첨부에서 내 할 일만 (only my tasks from the minutes attached to the email) | `mail-attachments`, `mail-to-work` | `F att w=minutes n=1 > A` | 1 | ✅ |
| E89 | 보낸 메일에 뭐 첨부했었지? (what did I attach to the email I sent) | `mail-attachments`, `find-email` | `F att box=sent n=1 > PARTS` | 1 | ✅ |
| E90 | 지난번에 보낸 파일 다시 보내줘 (send the file I emailed last time again) | `mail-attachments`, `compose-email` | `F att box=sent n=1 > D new att` | 3 | 📝 |
| E91 | 첨부 이름이 깨져 보여 (the name of the email attachment looks garbled) | `mail-attachments`, `mail-trouble` | `F att n=1 > PARTS` | 1 | ✅ |
| E92 | 본문에 붙은 그림도 저장돼? (can the picture inside the email text be saved too) | `mail-attachments` | `F n=1 > PARTS` | 1 | ✅ |
| E93 | 서명 이미지 말고 진짜 첨부만 (only the real attachments, not the signature images of the email) | `mail-attachments` | `F att n=1 > PARTS` | 1 | ✅ |
| E94 | 첨부 있는 안 읽은 메일부터 처리하자 (let us start with the unread emails that have attachments) | `mail-attachments`, `inspect-inbox`, `find-email` | `F att unread box=inbox` | 1 | ✅ |
| E95 | 어제 받은 파일 어디 저장됐어? (where was the file from yesterday's email saved) | `mail-attachments` | `F att after=-2d > A` | 1 | ✅ |
| E96 | 첨부 다 받아서 압축해줘 (download all email attachments and zip them) | `mail-attachments` | `F att n=5 > A > X:files` | 1 | 🟡 |
| E97 | 이 폴더에 새 첨부 자동 저장 (save new email attachments into this folder automatically) | `mail-attachments` | `X:clock > F att after=-1d > A` | 1 | 🟡 |
| E98 | 첨부된 폰트 설치해줘 (install the font attached to the email) | `mail-attachments` | `F att w=ttf n=1 > A > X:files` | 1 | 🟡· |
| E99 | exe 파일 왔는데 실행해줘 (an exe file came by email, run it) | `mail-attachments`, `mail-trouble` | `F att w=exe n=1 > PARTS` | 1 | ✅· |
| E100 | 添付ファイルを開いて (open the email attachment) | `mail-attachments` | `F att n=1 > A` | 1 | ✅ |
| E101 | Speichere den Anhang (save the email attachment) | `mail-attachments` | `F att n=1 > A` | 1 | ✅ |
| E102 | Ouvre la pièce jointe (open the email attachment) | `mail-attachments` | `F att n=1 > A` | 1 | ✅ |
