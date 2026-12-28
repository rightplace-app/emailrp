# H. Several steps and several Applets

How to read this table: [requests.md](../requests.md). 147 requests.

| | Request | Skill | Way | Found | Run |
|---|---|---|---|---|---|
| H1 | 이 메일들로 할 일 만들어줘 (make tasks from these emails) | `mail-to-work` | readMessages, task.addTask | 1 | 🟡 |
| H2 | 올해 결제 메일 전부 찾아서 시트로 정리해줘 (find all payment emails of this year and put them in a spreadsheet) | `mail-to-work` | findMail, readAttachment, spreadsheet | 1 | 🟡 |
| H3 | make tasks from the bug reports customers mailed | `mail-to-work` | findMail, readMessages, task.addTask, addComment | 1 | 🟡 |
| H4 | 프로젝트 메일 읽고 경과 보고서 문서로 써줘 (read the project emails and write a progress report document) | `mail-to-work` | findMail, readMessages, docs | 1 | 🟡 |
| H5 | 시트에 있는 숫자로 이 메일에 답장해줘 (answer this email with the numbers from the spreadsheet) | `mail-to-work` | readMessages, spreadsheet, prepareDraft | 1 | 🟡 |
| H6 | 지원자 메일을 표로 만들고 이력서는 폴더에 모아줘 (make a table of applicants from their emails and save their resumes in a folder) | `mail-to-work` | findMail, readMessages, readAttachment, spreadsheet | 1 | 🟡 |
| H7 | 담당자별로 남은 할 일을 각자에게 메일로 보내줘 (email each person their open tasks) | `mail-to-work` | task, prepareDraft per person, sendDraft | 1 | 🟡 |
| H8 | 계약서 메일 오면 알려주고 할 일도 만들어줘 (tell me when the contract email arrives and make a task) | `mail-to-work` | findNewMail at intervals, task.addTask | 1 | 🟡 |
| H9 | 청구서 금액 합계 내서 회계사한테 메일로 보내줘 (add up the invoice amounts from emails and mail the total to the accountant) | `mail-to-work` | findMail, readAttachment, prepareDraft attachments | 1 | 🟡 |
| H10 | 답장 안 온 견적 요청 찾아서 업체별로 재촉 메일 써줘 (find quote requests without an answer and write a reminder email for each supplier) | `mail-digest` | listWaiting others, readMessages, prepareDraft reply | 2 | 🟡 |
| H11 | 메일로 온 회의 요청 전부 모아서 언제가 비는지 정리해줘 (collect the meeting requests from my emails and see when I am free) | `mail-to-work` | findMail, readMessages, readAttachment ics | 1 | ✅ |
| H12 | 고객 문의 메일을 유형별로 나눠서 표로 만들고 답장 초안까지 써줘 (sort customer inquiry emails by type into a table and draft the replies) | `mail-to-work` | findMail, readMessages, spreadsheet, prepareDraft | 1 | 🟡 |
| H13 | 구독 서비스 결제 메일 모아서 한 달에 얼마 나가는지 알려줘 (collect subscription payment emails and tell me the monthly cost) | `mail-to-work` | findMail, readMessages, readAttachment | 1 | ✅ |
| H14 | 여행 예약 메일 모아서 일정표 만들어줘 (make an itinerary from my travel booking emails) | `mail-to-work` | findMail, readMessages, docs | 1 | 🟡 |
| H15 | 메일에서 연락처 뽑아서 명단 만들어줘 (extract contacts from emails into a list) | `mail-to-work` | findMail, readMessages, spreadsheet | 1 | 🟡 |
| H16 | 이 메일 대화 내용으로 회의록 만들고 참석자들한테 보내줘 (write meeting minutes from this email conversation and send them to the participants) | `mail-to-work` | readMessages threadId, docs, prepareDraft | 1 | 🟡 |
| H17 | 서버 경고 메일 모아서 언제 자주 나는지 분석해줘 (collect server alert emails and analyze when they happen) | `mail-to-work` | findMail pages, listSenders | 2 | ✅ |
| H18 | 뉴스레터 최근 다섯 개 읽고 핵심만 정리한 다음 원본은 보관해줘 (read the last five newsletters, summarize them and archive the originals) | `mail-digest` | findMail, readMessages, tidyMail | 2 | 🟡 |
| H19 | 거래처가 계좌 바뀌었다는데 진짜인지 보고 답장 초안 써줘 (a supplier emailed new bank details, check whether it is genuine and draft a reply) | `mail-trouble` | readMessages includeLinks, findMail, prepareDraft | 1 | 🟡 |
| H20 | 메일에 첨부된 CSV를 시트에 넣고 합계 메일로 답장해줘 (put the CSV attached to the email into a spreadsheet and reply with the total) | `mail-to-work` | readAttachment text, spreadsheet, prepareDraft reply | 1 | 🟡 |
| H21 | 지난 분기 고객사별 메일 주고받은 횟수를 표로 만들어줘 (make a table of how many emails I exchanged with each customer last quarter) | `mail-to-work` | findMail, getSender, spreadsheet | 1 | 🟡 |
| H22 | 환불 요청 메일 찾아서 처리 안 된 것만 할 일로 올려줘 (find refund request emails and make tasks for the unhandled ones) | `mail-to-work` | findMail, listWaiting, readMessages, task | 1 | 🟡 |
| H23 | 코드 받아서 로그인하고 청구서 내려받아 회계 메일로 보내줘 (get the login code from email, download the invoice and email it to accounting) | `mail-to-work` | browser, findNewMail, prepareDraft files | 1 | 🟡 |
| H24 | 매일 아침 중요한 메일만 요약해서 알려줘 (summarize the important emails every morning) | `mail-digest` | findMail after, readMessages, run by a schedule outside | 1 | 🟡 |
| H25 | 두 계정에 흩어진 이 고객 메일을 시간 순서로 정리해줘 (put the emails with this customer from both accounts in order of time) | `mail-digest` | findMail, readMessages | 3 | ✅ |
| H26 | 보낸 견적 중에 답 없는 것과 가격을 표로 만들어줘 (make a table of the quotes I sent that got no answer, with the prices) | `mail-to-work` | listWaiting others, readAttachment, spreadsheet | 2 | 🟡 |
| H27 | 이 메일 내용이 맞는지 계약서 첨부랑 비교해줘 (check this email against the attached contract) | `mail-attachments` | readMessages, readAttachment | 1 | ✅ |
| H28 | 신규 가입 메일 확인하고 환영 메일 초안 만들어줘 (check new sign-up emails and draft a welcome email) | `mail-to-work` | findMail, readMessages, prepareDraft | 7 | 🟡 |
| H29 | 메일 읽고 할 일 뽑아줘 (get the tasks out of my emails) | `mail-to-work` | `F box=inbox after=-7d r=10 > X:task` | 1 | 🟡 |
| H30 | 이 메일 할 일로 (make this email a task) | `mail-to-work` | `F box=inbox n=1 r=1 > X:task` | 1 | 🟡 |
| H31 | 답장해야 할 메일 할 일 보드에 올려 (put the emails I must answer on the task board) | `mail-to-work`, `mail-digest` | `W me r=5 > X:task` | 2 | 🟡 |
| H32 | 마감 있는 메일 할 일로, 날짜까지 (make tasks with due dates from emails with a deadline) | `mail-to-work` | `F w=deadline r=10 > X:task` | 1 | 🟡 |
| H33 | 버그 신고 메일 모아서 중복 빼고 티켓으로 (make tickets from bug report emails without duplicates) | `mail-to-work` | `F w=bug n=20 r=10 > X:task` | 1 | 🟡 |
| H34 | 할 일 끝나면 요청한 사람한테 메일 보내줘 (when the task is done email the person who asked for it) | `mail-to-work`, `compose-email` | `X:task > D new` | 2 | 🟡 |
| H35 | 메일에서 온 요청 처리하고 답장까지 (handle the request from the email and reply) | `mail-to-work`, `compose-email` | `F from=$person n=1 r=1 > D reply` | 2 | 📝 |
| H36 | 영수증 메일로 지출 내역 시트 만들어줘 (make an expense spreadsheet from my receipt emails) | `mail-to-work` | `F w=receipt n=50 r=10 > X:sheet` | 1 | 🟡 |
| H37 | 해외 결제 메일만 원화로 환산해서 표로 (a table of foreign payment emails converted into won) | `mail-to-work` | `F w=payment n=30 r=10 > X:web > X:sheet` | 2 | 🟡 |
| H38 | 월별 구독료 표 (a table of monthly subscription costs from my emails) | `mail-to-work` | `F w=subscription n=50 r=10 > X:sheet` | 1 | 🟡 |
| H39 | 작년하고 올해 결제 메일 비교해줘 (compare this year's payment emails with last year's) | `mail-to-work` | `F w=payment after=2025-01-01 before=2026-01-01 n=50 > F w=payment after=2026-01-01 n=50 > X:sheet` | 1 | 🟡 |
| H40 | 주문 메일들 시트에 한 줄씩 (one spreadsheet row for each order email) | `mail-to-work` | `F w=order n=50 r=10 > X:sheet` | 1 | 🟡 |
| H41 | 주문 메일 오면 재고 시트에서 빼줘 (when an order email comes subtract it in the stock spreadsheet) | `mail-to-work` | `N text=order > X:sheet` | 1 | 🟡 |
| H42 | 고객 문의 자주 묻는 질문으로 정리해줘 (turn customer inquiry emails into a list of frequent questions) | `mail-to-work` | `F w=question n=30 r=10 > X:docs` | 1 | 🟡 |
| H43 | 고객 불만 유형별 통계 (statistics of the complaint types in customer emails) | `mail-to-work` | `F w=complaint n=30 r=10 > X:sheet` | 1 | 🟡 |
| H44 | 추천사 쓸 만한 고객 메일 골라서 문서로 (pick customer emails for testimonials into a document) | `mail-to-work` | `F w=thank n=30 r=10 > X:docs` | 1 | 🟡 |
| H45 | 메일 내용으로 제안서 써줘 (write a proposal from the content of the emails) | `mail-to-work` | `F from=$person n=5 r=5 > X:docs` | 2 | 🟡 |
| H46 | 이 메일 대화로 프로젝트 문서 만들어줘 (make a project document from this email conversation) | `mail-to-work` | `F from=$person n=1 > RT > X:docs` | 1 | 🟡 |
| H47 | 요구사항 메일들 정리해서 명세서로 (turn the requirement emails into a specification) | `mail-to-work` | `F w=requirement n=20 r=10 > X:docs` | 1 | 🟡 |
| H48 | 메일로 받은 피드백 문서에 반영해줘 (put the feedback from the emails into the document) | `mail-to-work` | `F w=feedback n=10 r=10 > X:docs` | 2 | 🟡 |
| H49 | 회의록 문서를 참석자한테 메일로 (email the minutes document to the participants) | `mail-to-work`, `compose-email` | `X:docs > D new` | 1 | 🟡 |
| H50 | 문서 링크 말고 내용으로 메일 보내줘 (email the content of the document, not a link) | `mail-to-work`, `compose-email` | `X:docs > D new html` | 2 | 🟡 |
| H51 | 문서 검토 요청 메일 써줘. 요점 넣어서 (write an email asking for a review of the document with its main points) | `mail-to-work`, `compose-email` | `X:docs > D new` | 1 | 🟡 |
| H52 | 시트에서 미납 고객만 골라 독촉 메일 (pick the unpaid customers from the spreadsheet and draft reminder emails) | `mail-to-work` | `X:sheet > D new` | 1 | 🟡 |
| H53 | 시트 명단에 이름 넣어서 개별 메일 (individual emails with the names from the spreadsheet) | `mail-to-work`, `send-via-smtp` | `X:sheet > D new > SD` | 1 | 🟡 |
| H54 | 생일인 고객 찾아서 축하 메일 초안 (find customers with a birthday in the spreadsheet and draft emails) | `mail-to-work` | `X:sheet > D new` | 1 | 🟡 |
| H55 | 매출 시트 요약해서 사장님께 메일 (summarize the sales spreadsheet and email it to my boss) | `mail-to-work`, `compose-email` | `X:sheet > D new` | 1 | 🟡 |
| H56 | 시트 바뀐 부분만 메일로 알려줘 (email only what changed in the spreadsheet) | `mail-to-work` | `X:sheet > D new` | 2 | 🟡 |
| H57 | 설문 답장 메일 집계해서 차트로 (count the survey answers in the emails and make a chart) | `mail-to-work` | `F w=survey n=50 r=10 > X:sheet` | 1 | 🟡 |
| H58 | 이력서 온 거 표로 정리하고 면접 메일 초안 (put applicants from emails into a table and draft interview emails) | `mail-to-work` | `F w=resume n=20 r=10 > X:sheet > D new` | 1 | 🟡 |
| H59 | 떨어진 지원자한테 일괄 불합격 메일 초안 (draft rejection emails for the applicants marked in the spreadsheet) | `mail-to-work`, `send-via-smtp` | `X:sheet > D new` | 1 | 🟡 |
| H60 | 견적 메일 다 비교해서 표로 만들고 추천해줘 (compare the quote emails in a table and recommend one) | `mail-to-work` | `F w=quote n=10 r=10 > X:sheet` | 2 | 🟡 |
| H61 | 제일 싼 업체한테 계약하자고 답장 초안 (draft a reply to the cheapest supplier from the quote emails) | `mail-to-work`, `compose-email` | `F w=quote n=5 r=5 > D reply` | 1 | 📝 |
| H62 | 나머지 업체한테는 거절 메일 (decline emails to the other suppliers) | `mail-to-work`, `compose-email`, `send-via-smtp` | `F w=quote n=5 > D reply` | 6 | 📝 |
| H63 | 항공 호텔 렌터카 메일 모아서 일정표 (an itinerary from the flight, hotel and car rental emails) | `mail-to-work` | `F w=booking n=20 r=10 > X:docs` | 3 | 🟡 |
| H64 | 여행 경비 메일에서 합계 내줘 (add up the travel costs from my emails) | `mail-to-work` | `F w=booking n=20 r=10` | 1 | ✅ |
| H65 | 출장 보고서 메일이랑 영수증으로 써줘 (write a trip report from the emails and receipts) | `mail-to-work` | `F w=trip n=20 r=10 > X:docs` | 1 | 🟡 |
| H66 | 예약 메일 일정 달력에 넣어줘 (put the bookings from my emails into the calendar) | `mail-to-work` | `F w=booking n=10 r=10 > X:calendar` | 1 | 🟡 |
| H67 | 회의 요청 메일 보고 캘린더 빈 시간으로 답장 (answer the meeting request email with free times from my calendar) | `mail-to-work`, `compose-email` | `F w=meeting n=1 r=1 > X:calendar > D reply` | 1 | 🟡 |
| H68 | 마감 메일 다 달력에 (put every deadline from my emails into the calendar) | `mail-to-work` | `F w=deadline n=20 r=10 > X:calendar` | 1 | 🟡 |
| H69 | 메일 온 링크 열어서 내용 확인하고 답장 (open the link in the email, read it and draft a reply) | `mail-to-work`, `compose-email` | `F from=$person n=1 > R links > X:web > D reply` | 3 | 🟡 |
| H70 | 메일로 온 설문 대신 작성해줘 (fill in the survey from the email for me) | `mail-to-work` | `F w=survey n=1 > R links > X:web` | 2 | 🟡 |
| H71 | 비밀번호 재설정하고 새 비번 저장까지 (reset the password with the emailed link and save the new one) | `mail-to-work`, `inspect-inbox` | `N subject=password > R links > X:web` | 3 | 🟡· |
| H72 | 가입하고 인증 메일까지 처리해줘 (sign me up and handle the confirmation email) | `mail-to-work`, `inspect-inbox` | `X:web > N > R links > X:web` | 1 | 🟡 |
| H73 | 청구서 사이트 들어가서 받아 회계사한테 (download the invoice from the site and email it to the accountant) | `mail-to-work` | `X:web > D new files` | 2 | 🟡 |
| H74 | 배송 조회해서 언제 오는지 알려줘. 번호는 메일에 (track my parcel, the number is in my email) | `mail-to-work`, `find-email` | `F w=tracking n=3 r=3 > X:web` | 2 | 🟡 |
| H75 | 환율 확인해서 견적 답장해줘 (check the exchange rate and answer the quote email) | `mail-to-work`, `compose-email` | `F w=quote n=1 r=1 > X:web > D reply` | 1 | 🟡 |
| H76 | 홈페이지 문의 메일이면 워드프레스에서 고객 찾아줘 (for this inquiry email look up the customer in WordPress) | `mail-to-work` | `F box=inbox n=1 r=1 > X:wordpress` | 1 | 🟡 |
| H77 | 주문 문의 메일에 주문 상태 찾아서 답장 (find the order status for this inquiry email and draft a reply) | `mail-to-work`, `compose-email` | `F w=order n=1 r=1 > X:shop > D reply` | 5 | 🟡 |
| H78 | 새 글 올리고 구독자한테 메일 초안 (publish the post and draft an email to the subscribers) | `mail-to-work`, `compose-email` | `X:wordpress > D new` | 5 | 🟡 |
| H79 | 메일에 온 원고 블로그에 올려줘 (put the text from this email on the blog) | `mail-to-work` | `F from=$person n=1 r=1 > X:wordpress` | 2 | 🟡 |
| H80 | 메일로 온 사진 보정해서 돌려줘 (edit the photo from the email and send it back) | `mail-to-work`, `mail-attachments` | `F att w=photo n=1 > A > X:image > D reply files` | 1 | 🟡 |
| H81 | 첨부 엑셀 시트에 합치고 완료 메일 (merge the Excel attachment into the spreadsheet and email that it is done) | `mail-to-work`, `mail-attachments` | `F att w=xlsx n=1 > A > X:sheet > D reply` | 1 | 🟡· |
| H82 | 메일 온 코드 오류 고쳐서 답장해줘 (fix the code error reported in the email and draft a reply) | `mail-to-work` | `F w=error n=1 r=1 > X:files > D reply` | 3 | 🟡 |
| H83 | 커밋 내역 정리해서 고객한테 진행 메일 (turn the git commits into a progress email for the customer) | `mail-to-work`, `compose-email` | `X:git > D new` | 3 | 🟡 |
| H84 | 서버 경고 메일 오면 서버 접속해서 확인해줘 (when a server alert email comes check the server) | `mail-to-work` | `N text=alert > X:ssh` | 9 | 🟡 |
| H85 | 백업 실패 메일 왔는지 매일 확인 (check every day whether a backup failure email came) | `mail-to-work`, `mail-digest`, `inspect-inbox` | `F w='backup failed' after=-1d > X:clock` | 3 | 🟡 |
| H86 | 메일 온 데이터 데이터베이스에 넣어줘 (put the data from the email into the database) | `mail-to-work` | `F att w=csv n=1 > A > X:database` | 1 | 🟡 |
| H87 | 데이터베이스에서 뽑은 숫자로 주간 보고 메일 (a weekly report email with numbers from the database) | `mail-to-work`, `compose-email` | `X:database > D new` | 1 | 🟡 |
| H88 | 고객사별로 메일 대화 요약 문서 하나씩 (one document per customer with a summary of our emails) | `mail-to-work` | `F from=$person n=20 r=10 > X:docs` | 1 | 🟡 |
| H89 | 신규 고객 메일이면 고객 시트에 추가 (add new customers from emails to the customer spreadsheet) | `mail-to-work` | `W me everyone days=7 r=5 > X:sheet` | 1 | 🟡 |
| H90 | 영업 메일 답 온 사람만 시트에 표시 (mark who answered my sales email in the spreadsheet) | `mail-to-work` | `W others days=30 > X:sheet` | 1 | 🟡 |
| H91 | 메일 오고 간 걸로 청구할 시간 계산해줘 (work out billable hours from the emails exchanged) | `mail-to-work` | `F from=$person n=30 > F to=$person box=sent n=30 > X:sheet` | 1 | 🟡 |
| H92 | 세금 신고용으로 영수증 메일 모아줘 (collect receipt emails for my tax return) | `mail-to-work`, `mail-attachments` | `F w=receipt after=2026-01-01 n=50 > A > X:sheet` | 1 | 🟡 |
| H93 | 기부금 영수증 메일 찾아 합계 (find donation receipt emails and add them up) | `mail-to-work`, `find-email` | `F w=donation n=20 r=10` | 1 | ✅ |
| H94 | 이 메일 근거로 분쟁 자료 정리 (collect evidence for the dispute from these emails) | `mail-to-work`, `mail-digest` | `F from=$person n=20 r=10 > X:docs` | 1 | 🟡 |
| H95 | 계약 위반 메일 증거 시간순으로 문서화 (document the emails about the breach of contract in order of time) | `mail-to-work`, `mail-digest` | `F w=contract n=20 r=10 > X:docs` | 2 | 🟡 |
| H96 | 메일 읽고 고객 답변 초안 열 개 만들어줘 (read ten customer emails and draft a reply to each) | `mail-to-work`, `compose-email` | `W me n=10 r=10 > D reply` | 1 | 📝 |
| H97 | 급한 것부터 답장 초안 써놓고 나한테 보여줘 (draft replies to the urgent emails first and show me) | `mail-to-work`, `mail-digest`, `compose-email` | `W me r=5 > D reply` | 1 | 📝 |
| H98 | FAQ 문서 보고 문의 메일 답장해줘 (answer the inquiry email from the FAQ document) | `mail-to-work`, `compose-email` | `X:docs > F w=question n=1 r=1 > D reply` | 1 | 🟡 |
| H99 | 가격표 시트 보고 견적 답장 (answer the quote request email from the price list spreadsheet) | `mail-to-work`, `compose-email` | `X:sheet > F w=quote n=1 r=1 > D reply` | 1 | 🟡 |
| H100 | 메일 오면 태그 달고 할 일 만들고 접수 답장까지 (for a new request email tag it, make a task and draft a confirmation) | `mail-to-work` | `N > T tag ids tag=Request > X:task > D reply` | 1 | 🟡 |
| H101 | 이 메일 관련된 거 다 찾아줘. 문서랑 시트도 (find everything about this email, documents and sheets too) | `mail-to-work`, `find-email` | `F box=inbox n=1 r=1 > X:search` | 1 | 🟡 |
| H102 | 메일 말고 채팅에 답이 있나 (maybe the answer is in the chat and not in an email) | `mail-to-work`, `find-email` | `F w=$word > X:chat` | 7 | 🟡 |
| H103 | 팀원한테 메일 내용 채팅으로 알려줘 (tell my team about this email in the chat) | `mail-to-work` | `F box=inbox n=1 r=1 > X:chat` | 1 | 🟡 |
| H104 | 고객 메일 번역해서 할 일에 붙여줘 (translate the customer email and attach it to the task) | `mail-to-work`, `mail-digest` | `F from=$person n=1 r=1 > X:task` | 1 | 🟡 |
| H105 | 메일 통계로 월간 리포트 만들어줘 (make a monthly report with my email statistics) | `mail-to-work` | `TS > S days=30 > X:docs` | 1 | 🟡 |
| H106 | 응답 시간이 평균 얼마나 걸려? 내가 (how long do I take on average to answer emails) | `mail-to-work`, `mail-digest` | `F box=sent n=50 > F box=inbox n=50` | 1 | ✅ |
| H107 | 어느 고객이 답장 제일 늦게 와? (which customer takes longest to answer my emails) | `mail-to-work`, `mail-digest` | `W others days=90 n=50` | 1 | ✅ |
| H108 | 연락 끊긴 고객 찾아서 안부 메일 초안 (find customers I lost contact with and draft an email) | `mail-to-work`, `mail-digest`, `compose-email` | `F box=sent before=-90d n=50 > D new` | 1 | 📝 |
| H109 | 받은 명함 메일로 연락처 시트 채워줘 (fill the contact spreadsheet from email signatures) | `mail-to-work` | `F box=inbox n=30 r=10 > X:sheet` | 1 | 🟡 |
| H110 | 메일로 온 비번들 다 모아서 지워줘 (find the passwords that were emailed to me and delete those emails) | `mail-to-work`, `mail-cleanup`, `find-email` | `F w=password n=30 > T trash ids` | 2 | ✅ |
| H111 | 오늘 메일 처리 다 해줘 (handle all of today's email) | `mail-to-work`, `mail-digest` | `F box=inbox after=-1d n=30 r=10 > W me days=2` | 1 | ✅ |
| H112 | run my inbox for me this morning (handle my inbox for me this morning) | `mail-to-work`, `mail-digest`, `mail-cleanup` | `F box=inbox after=-1d n=30 r=10 > S days=1` | 2 | ✅ |
| H113 | turn this email into a ticket | `mail-to-work` | `F box=inbox n=1 r=1 > X:task` | 1 | 🟡 |
| H114 | log these leads in my sheet (log the leads from my emails in my spreadsheet) | `mail-to-work` | `F w=interested n=20 r=10 > X:sheet` | 1 | 🟡 |
| H115 | build a table of who owes me money from my emails | `mail-to-work` | `F w=unpaid n=30 r=10 > X:sheet` | 1 | 🟡 |
| H116 | write a case study from my mails with this client (write a case study from my emails with this client) | `mail-to-work` | `F from=$person n=20 r=10 > X:docs` | 1 | 🟡 |
| H117 | when Sam replies, update the task (when Sam answers by email update the task) | `mail-to-work`, `inspect-inbox` | `N from=$person > X:task` | 4 | 🟡· |
| H118 | compare the emailed specs with our document (compare the specification in the email with our document) | `mail-to-work` | `F w=spec n=1 r=1 > X:docs` | 2 | 🟡 |
| H119 | check my mail, tasks and calendar and plan my day | `mail-to-work`, `mail-digest` | `W me r=5 > X:task > X:calendar` | 1 | 🟡 |
| H120 | 请把发票邮件整理成表格 (put the invoice emails into a spreadsheet) | `mail-to-work` | `F w=invoice n=30 r=10 > X:sheet` | 1 | 🟡 |
| H121 | 請求書のメールを表にまとめて (put the invoice emails into a spreadsheet) | `mail-to-work` | `F w=invoice n=30 r=10 > X:sheet` | 1 | 🟡 |
| H122 | Mach aus dieser Mail eine Aufgabe (make a task from this email) | `mail-to-work` | `F box=inbox n=1 r=1 > X:task` | 1 | 🟡 |
| H123 | 견적 메일 읽고 원가 시트랑 비교해서 마진 안 나오면 거절 초안 (read the quote request email, compare with the cost spreadsheet and draft a refusal if there is no margin) | `mail-to-work`, `compose-email` | `F w=quote n=1 r=1 > X:sheet > D reply` | 1 | 🟡 |
| H124 | 이번 주 고객 메일 요약하고 할 일 만들고 팀한테 공유 메일 초안까지 (summarize this week's customer emails, make tasks and draft an email to the team) | `mail-to-work`, `mail-digest` | `F box=inbox after=-7d n=50 r=10 > X:task > D new` | 1 | 🟡 |
| H125 | 영수증 첨부 받아서 폴더에 넣고 시트에 적고 태그 달아줘 (save the receipt attachments from emails into a folder, log them in a spreadsheet and tag the emails) | `mail-to-work`, `mail-attachments` | `F att w=receipt n=20 > A > X:files > X:sheet > T tag ids tag=Logged` | 1 | 🟡 |
| H126 | 계약 메일 찾아서 만료일을 달력에 넣고 한 달 전에 갱신 메일 초안 만들게 할 일 등록 (find the contract email, put its end date into the calendar and make a task to draft the renewal email a month before) | `mail-to-work` | `F w=contract n=5 r=5 > X:calendar > X:task` | 1 | 🟡 |
| H127 | 뉴스레터 다섯 개 요약해서 문서로 저장하고 원본은 휴지통 (summarize five newsletter emails into a document and bin the originals) | `mail-to-work`, `mail-digest`, `mail-cleanup` | `F from=$news n=5 r=5 > X:docs > T trash ids` | 1 | 🟡 |
| H128 | 답 없는 고객한테 재촉 초안 쓰고 두 번째인 사람은 할 일로 (draft reminders to customers who have not answered my email and make a task for those reminded twice) | `mail-to-work`, `mail-digest`, `compose-email` | `W others older=5 r=5 > D reply > X:task` | 1 | 🟡 |
| H129 | 메일로 온 회의 요청 수락 답장하고 달력에 넣고 준비 문서 만들어줘 (draft an acceptance of the meeting request email, add it to the calendar and make a preparation document) | `mail-to-work`, `compose-email` | `F w=meeting n=1 r=1 > D reply > X:calendar > X:docs` | 1 | 🟡 |
| H130 | 지난달 결제 메일 합계 내고 예산 시트보다 많으면 어디서 늘었는지 메일로 정리 (add up last month's payment emails, compare with the budget spreadsheet and draft an email on what grew) | `mail-to-work` | `F w=payment after=-31d n=50 r=10 > X:sheet > D new` | 1 | 🟡 |
| H131 | 고객 이름만 줄게. 메일, 할 일, 문서에서 다 모아 한 장으로 (from a customer's name collect their emails, tasks and documents on one page) | `mail-to-work`, `mail-digest` | `F from=$person n=20 r=10 > X:task > X:docs` | 1 | 🟡 |
| H132 | 사기 메일인지 보고 맞으면 지우고 팀에 주의 메일 초안 (check whether the email is a scam, if so bin it and draft a warning email to the team) | `mail-trouble`, `mail-to-work` | `F box=inbox n=1 r=1 > R links > T trash ids > D new` | 1 | 📝 |
| H133 | 반송된 주소들 모아서 고객 시트에서 고칠 수 있게 표시 (collect the addresses that bounced and mark them in the customer spreadsheet) | `mail-trouble`, `mail-to-work` | `F from=mailer-daemon n=20 r=10 > X:sheet` | 1 | 🟡 |
| H134 | 보낸 견적 메일이랑 받은 발주 메일 맞춰서 빠진 거 찾아줘 (match the quotes I emailed with the order emails I got and find what is missing) | `mail-to-work`, `mail-digest` | `F w=quote box=sent n=20 > F w=order n=20 r=10 > X:sheet` | 2 | 🟡 |
| H135 | 인증 코드로 두 사이트 로그인해서 청구서 둘 다 받아 합계 답장 (sign in to two sites with the emailed codes, download both invoices and reply with the total) | `mail-to-work`, `inspect-inbox` | `X:web > N text=code > X:web > D reply files` | 1 | 🟡 |
| H136 | 영문 계약 메일 번역해서 문서로 만들고 쟁점 표시한 다음 질문 메일 초안 (translate the English contract email into a document, mark the issues and draft an email with questions) | `mail-to-work`, `mail-digest`, `compose-email` | `F w=contract n=1 r=1 > X:docs > D reply` | 1 | 🟡 |
| H137 | 일주일 치 문의 메일을 유형별로 태그 달고 많은 유형부터 답장 틀 만들어줘 (tag a week of inquiry emails by type and draft a reply for the most frequent types) | `mail-to-work`, `mail-cleanup`, `compose-email` | `F box=inbox after=-7d n=50 r=10 > T tag ids tag=Question > D new` | 2 | 📝 |
| H138 | 신청 메일 순서대로 열 명까지만 확정 메일, 나머지는 대기 메일 초안 (draft confirmation emails for the first ten sign-ups by email and waiting list emails for the rest) | `mail-to-work`, `send-via-smtp`, `compose-email` | `F w=application n=30 r=10 > X:sheet > D reply` | 1 | 🟡 |
| H139 | 같은 고객이 메일하고 채팅으로 물어본 거 합쳐서 답장 한 번에 (combine what the customer asked by email and in the chat and draft one reply) | `mail-to-work`, `compose-email` | `F from=$person n=5 r=5 > X:chat > D reply` | 2 | 🟡 |
| H140 | 메일 온 디자인 시안 이미지 받아서 의견 적고 답장 초안 (get the design images from the email, note comments and draft a reply) | `mail-to-work`, `mail-attachments` | `F att w=design n=1 > A > X:image > D reply` | 2 | 🟡 |
| H141 | 내일 회의 참석자들하고 최근 메일 훑어서 한 사람당 두 줄로 (go through my recent emails with each participant of tomorrow's meeting, two lines per person) | `mail-to-work`, `mail-digest` | `X:calendar > F from=$person n=5 r=5` | 2 | 🟡 |
| H142 | 매달 말 구독료 메일 모아서 시트에 적고 늘었으면 알려줘 (at the end of each month log the subscription payment emails in a spreadsheet and tell me if the cost grew) | `mail-to-work` | `F w=subscription after=-31d r=10 > X:sheet > X:clock` | 1 | 🟡 |
| H143 | 부재중이라고 답 온 사람은 돌아오는 날에 다시 보내게 할 일로 (for everyone whose out of office reply came, make a task to email them again on the day they are back) | `mail-to-work` | `F w='out of office' n=20 r=10 > X:task` | 4 | 🟡 |
| H144 | 샘이 첨부로 준 원고 읽고 고칠 데 문서로 정리해서 답장에 붙여줘 (read the manuscript Sam attached to the email, write the corrections in a document and attach it to a reply) | `mail-to-work`, `mail-attachments`, `compose-email` | `F att from=$person n=1 > A > X:docs > D reply files` | 1 | 🟡· |
| H145 | 작년 이맘때 보낸 행사 안내 메일 찾아서 날짜만 바꾸고 참석했던 사람들한테 초안 (find last year's event email, change the dates and draft it to the people who came) | `mail-to-work`, `compose-email`, `find-email` | `F box=sent w=event before=-300d n=3 r=1 > D new` | 1 | 📝 |
| H146 | 거래처별 미결 사항을 메일에서 뽑아 표로 만들고 거래처마다 확인 메일 초안 (list the open points per supplier from the emails in a table and draft an email to each supplier) | `mail-to-work` | `W me days=60 n=20 r=10 > X:sheet > D new` | 1 | 🟡 |
| H147 | 서비스 가격 인상 메일 다 찾아서 표로, 해지할 거 고르면 해지 메일 초안 (find every price increase email, make a table and draft cancellation emails for the ones I choose) | `mail-to-work` | `F w='price increase' n=20 r=10 > X:sheet > D new` | 1 | 🟡 |
