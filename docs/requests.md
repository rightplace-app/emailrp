# What people ask of their mail

The requests the Email Applet's tools and skills are made for, in the words a person would use, with the way an agent
takes. When a tool or a skill changes, go through the ones it touches; add the ones that turn up in use.

| Mark | Meaning |
|---|---|
| ✅ | The calls of this way were run on the real app, on two Gmail accounts (2026-12-28) |
| 🟡 | Its mail calls were run; the whole way, with the other Applet, the browser or many recipients, was not |
| 🧪 | Run in the backend's tests only |
| ⏳ | Needs a RightPlace newer than 1.0.0-rc.21: attaching a file from the computer (`mail.addDraftFile`), and archiving on Gmail, which up to that version leaves the mail in Gmail's own inbox |
| ⛔ | Not possible with mail; the skill says so and what to do in its place |

No other mail server than Gmail was tried. Changing mails was tried on marked test mails only.

**110 requests:** ✅ 69, 🟡 29, 🧪 4, ⏳ 6, ⛔ 2

## A. New mail

| | Request | Skill | Way | |
|---|---|---|---|---|
| A1 | 방금 온 인증 코드 알려줘 (get the verification code that just arrived by email) | `inspect-inbox` | findNewMail | ✅ |
| A2 | get me the verification code Acme just emailed | `inspect-inbox` | findNewMail from | ✅ |
| A3 | 코드 요청했으니까 올 때까지 기다렸다가 알려줘 (I requested a code, wait until the email comes and tell me the code) | `inspect-inbox` | findNewMail waitSeconds | ✅ |
| A4 | 가입 확인 메일에 있는 링크 열어줘 (open the confirmation link in the sign-up email) | `inspect-inbox` | findNewMail, newestBody.links, browser | 🟡 |
| A5 | any new emails? | `inspect-inbox` | findMail inbox unread | ✅ |
| A6 | 오늘 온 메일 보여줘 (show today's emails) | `inspect-inbox` | findMail inbox after | ✅ |
| A7 | 안 읽은 메일 몇 개야 (how many unread emails do I have) | `inspect-inbox` | listMailboxes unseenCount, findMail unread | ✅ |
| A8 | 제일 최근 메일 열어봐 (open the most recent email) | `inspect-inbox` | findMail inbox limit 1, readMessages | ✅ |
| A9 | 이 메일 읽음으로 표시해줘 (mark this email as read) | `inspect-inbox` | tidyMail markRead messageIds | ✅ |
| A10 | 이 메일에 별표 달아줘 (star this email) | `inspect-inbox` | tidyMail star messageIds | ✅ |
| A11 | 이 메일을 다른 폴더로 옮겨줘 (move this email to another folder) | `inspect-inbox` | move | ✅ |
| A12 | 회사 계정에 온 메일만 보여줘 (show only the emails in my work account) | `inspect-inbox` | findMail inbox accountId | ✅ |

## B. Finding earlier mail

| | Request | Skill | Way | |
|---|---|---|---|---|
| B1 | 작년에 도메인 산 영수증 찾아줘 (find the receipt email for the domain I bought last year) | `find-email` | findMail words after before | ✅ |
| B2 | what did Anna write about the invoice? | `find-email` | findMail from words | ✅ |
| B3 | 내가 지난달에 김 대표한테 보낸 메일 찾아줘 (find the email I sent to Mr Kim last month) | `find-email` | findMail to mailbox sent | ✅ |
| B4 | mails with attachments from March | `find-email` | findMail hasAttachment after before | ✅ |
| B5 | 별표 해 둔 메일 보여줘 (show my starred emails) | `find-email` | findMail starred | ✅ |
| B6 | 견적서 메일 어디 있지? 제목은 기억 안 나 (find the email with the quote, I do not remember the subject) | `find-email` | findMail words, second word | ✅ |
| B7 | 스팸함에 잘못 들어간 메일 찾아줘 (find an email that wrongly went to the spam folder) | `find-email` | findMail mailbox spam | ✅ |
| B8 | 5년 전에 주고받은 계약 메일 찾아줘 (find a contract email from five years ago) | `find-email` | findMail before, server | ✅ |
| B9 | 이 회사하고 메일을 언제부터 주고받았어? (since when have I been emailing with this company) | `find-email` | getSender, findMail | ✅ |
| B10 | find the email with the flight booking number | `find-email` | findMail words | ✅ |
| B11 | 두 계정 다 뒤져서 그 사람 메일 찾아줘 (search both email accounts for mails from this person) | `find-email` | findMail from | ✅ |
| B12 | 휴지통에 있는 메일에서 찾아줘 (search for an email in the trash) | `find-email` | findMail mailbox trash | ✅ |
| B13 | 제목에 회의록이 들어간 메일 전부 (all emails with meeting minutes in the subject) | `find-email` | findMail subject, before for the next page | ✅ |

## C. Summaries and answers that are due

| | Request | Skill | Way | |
|---|---|---|---|---|
| C1 | 오늘 온 메일 요약해줘 (summarize the emails that came today) | `mail-digest` | findMail, readMessages | ✅ |
| C2 | anything important in my mail this morning? | `mail-digest` | findMail, listWaiting, readMessages | ✅ |
| C3 | 내가 아직 답장 안 한 메일 뭐 있어? (which emails have I not answered yet) | `mail-digest` | listWaiting | ✅ |
| C4 | who has not answered me? | `mail-digest` | listWaiting others | ✅ |
| C5 | 이 대화에서 결론이 뭐였어? (what was the conclusion of this email conversation) | `mail-digest` | readMessages threadId | ✅ |
| C6 | 이번 주 메일 중에 마감 있는 것만 알려줘 (which emails of this week have a deadline) | `mail-digest` | findMail after, readMessages | ✅ |
| C7 | 휴가 동안 온 메일 정리해서 보고해줘 (report on the emails that came during my vacation) | `mail-digest` | findMail after before, listWaiting, readMessages | ✅ |
| C8 | 긴 메일 하나 세 줄로 줄여줘 (shorten this long email to three lines) | `mail-digest` | readMessages maxChars | ✅ |
| C9 | 영어 메일 한국어로 번역해서 알려줘 (translate this English email into Korean) | `mail-digest` | readMessages | ✅ |
| C10 | what did we agree on with Acme? | `mail-digest` | findMail, readMessages threadId | ✅ |
| C11 | 답장 안 온 사람들한테 다시 물어보게 목록 뽑아줘 (list the people who have not replied so I can ask them again) | `mail-digest` | listWaiting others, readMessages | ✅ |
| C12 | 누가 나한테 메일을 제일 많이 보내? (who sends me the most email) | `mail-cleanup` | listSenders | ✅ |

## D. Writing and sending

| | Request | Skill | Way | |
|---|---|---|---|---|
| D1 | 샘한테 납기 늦어진다고 메일 써줘 (write an email to Sam that the delivery is delayed) | `compose-email` | findMail for the address, prepareDraft | ✅ |
| D2 | 이 메일에 정중하게 거절하는 답장 써줘 (write a polite reply declining this email) | `compose-email` | readMessages, prepareDraft reply | ✅ |
| D3 | reply to everyone that Tuesday works | `compose-email` | prepareDraft replyAll | ✅ |
| D4 | 이 메일 앤한테 전달해줘 (forward this email to Ann) | `compose-email` | prepareDraft forward | ✅ |
| D5 | 초안 좀 더 짧게 고쳐줘 (make the email draft shorter) | `compose-email` | prepareDraft draftId | ✅ |
| D6 | 평소 내 말투로 써줘 (write the email in my usual tone) | `compose-email` | findMail to sent, readMessages, prepareDraft | 🟡 |
| D7 | 보고서 파일 붙여서 메일 보내줘 (send an email with the report file attached) | `compose-email` | prepareDraft files | ⏳ |
| D8 | 지난번 메일에 있던 계약서 붙여서 새 메일 써줘 (write a new email with the contract from an earlier email attached) | `compose-email` | prepareDraft attachments | 🧪 |
| D9 | send it | `send-via-smtp` | sendDraft | ✅ |
| D10 | 그래 보내 (yes, send the email) | `send-via-smtp` | sendDraft | ✅ |
| D11 | 숨은 참조로 회계팀 넣어서 보내줘 (send the email with accounting in bcc) | `compose-email` | prepareDraft bcc | 🧪 |
| D12 | 내일 아침 9시에 보내줘 (send this email tomorrow at 9) | `compose-email` | not possible: draft and a reminder | ⛔ |
| D13 | 일본어로 답장 써줘 (reply to this email in Japanese) | `compose-email` | readMessages, prepareDraft reply | 🟡 |
| D14 | 쓰다 만 메일 있어? (do I have unfinished email drafts) | `compose-email` | listDrafts | ✅ |
| D15 | 회사 주소로 보내줘 (send it from my work address) | `compose-email` | listAccounts, prepareDraft accountId | ✅ |
| D16 | 열 명한테 각각 이름 넣어서 초대 메일 보내줘 (send ten people an invitation email with their names) | `send-via-smtp` | prepareDraft per person, sendDraft | 🟡 |

## E. Attachments

| | Request | Skill | Way | |
|---|---|---|---|---|
| E1 | 안나가 보낸 계약서 PDF 읽어줘 (read the contract PDF that Anna emailed) | `mail-attachments` | findMail hasAttachment, readAttachment | ✅ |
| E2 | save all invoices of this month | `mail-attachments` | findMail, readMessages, readAttachment | ✅ |
| E3 | 첨부된 엑셀에 뭐가 들어 있어? (what is in the Excel file attached to the email) | `mail-attachments` | readAttachment path | ✅ |
| E4 | 메일로 온 사진들 폴더에 모아줘 (save the photos I got by email into a folder) | `mail-attachments` | findMail, readAttachment | ✅ |
| E5 | 두 계약서 버전 차이 알려줘 (compare the two contract versions attached to emails) | `mail-attachments` | readAttachment twice | ✅ |
| E6 | 첨부파일이 여러 개인데 견적서만 열어줘 (open only the quote among the attachments of the email) | `mail-attachments` | readAttachment name | 🧪 |
| E7 | 첨부된 일정 파일 내용 알려줘 (what does the calendar file attached to the email say) | `mail-attachments` | readAttachment text | 🧪 |
| E8 | 첨부파일 있는 메일을 첨부까지 그대로 전달해줘 (forward the email with its attachments) | `mail-attachments` | prepareDraft forward | 🟡 |

## F. Cleaning up

| | Request | Skill | Way | |
|---|---|---|---|---|
| F1 | clean up my inbox | `mail-cleanup` | listSenders, tidyMail | ⏳ |
| F2 | 뉴스레터 전부 보관해줘 (archive all newsletters) | `mail-cleanup` | listSenders, tidyMail senders | ⏳ |
| F3 | unsubscribe me from these newsletters | `mail-cleanup` | readMessages unsubscribe, browser | 🟡 |
| F4 | 구독 해지 링크 찾아줘 (find the unsubscribe links) | `mail-cleanup` | listSenders, readMessages | ✅ |
| F5 | 한 달 지난 알림 메일 다 치워줘 (remove notification emails older than a month) | `mail-cleanup` | tidyMail olderThanDays | ⏳ |
| F6 | 전부 읽음으로 바꿔줘 (mark all emails as read) | `mail-cleanup` | tidyMail markRead | ✅ |
| F7 | 이 회사에서 온 메일 전부 휴지통에 버려 (move all emails from this company to the trash) | `mail-cleanup` | tidyMail trash from | ✅ |
| F8 | 프로젝트 메일에 태그 붙여줘 (tag the project emails) | `mail-cleanup` | tidyMail tag | ✅ |
| F9 | 방금 보관한 거 되돌려줘 (undo the archiving of the emails I just archived) | `mail-cleanup` | move | ✅ |
| F10 | 별표 한 건 빼고 정리해줘 (clean up my emails except the starred ones) | `mail-cleanup` | tidyMail, starred stays | ⏳ |
| F11 | 누가 내 받은편지함을 제일 많이 채우고 있어? (who fills up my inbox the most) | `mail-cleanup` | listSenders | ✅ |
| F12 | 앞으로 이 사람 메일은 자동으로 보관해줘 (always archive emails from this sender automatically) | `mail-cleanup` | not possible: the provider's own rules | ⛔ |
| F13 | 이 태그 없애줘 (delete this email tag) | `mail-cleanup` | listTags, deleteTag | ✅ |

## G. Trouble and doubt

| | Request | Skill | Way | |
|---|---|---|---|---|
| G1 | 메일이 안 와 (I am not receiving any emails) | `mail-trouble` | testConnection, syncStatus, findNewMail | ✅ |
| G2 | my mail bounced, why? | `mail-trouble` | findMail mailer-daemon, readMessages | ✅ |
| G3 | 아까 보낸 메일 제대로 갔어? (did the email I sent earlier go out) | `mail-trouble` | findMail sent | ✅ |
| G4 | is this mail a scam? | `mail-trouble` | readMessages includeLinks, findMail | ✅ |
| G5 | 은행이라고 온 메일인데 진짜야? (is this email from my bank real) | `mail-trouble` | readMessages includeLinks, findMail | ✅ |
| G6 | 고객이 메일을 보냈다는데 없어 (a customer says they emailed me but I have nothing) | `mail-trouble` | findMail server always, spam, trash | ✅ |
| G7 | 계정이 연결이 끊긴 것 같아 (my email account seems to be disconnected) | `mail-trouble` | listAccounts, testConnection | ✅ |
| G8 | 메일 동기화가 멈춘 것 같아 (email sync seems to have stopped) | `mail-trouble` | syncStatus, syncMailbox, repairSync | ✅ |

## H. Several steps and several Applets

| | Request | Skill | Way | |
|---|---|---|---|---|
| H1 | 이 메일들로 할 일 만들어줘 (make tasks from these emails) | `mail-to-work` | readMessages, task.addTask | 🟡 |
| H2 | 올해 결제 메일 전부 찾아서 시트로 정리해줘 (find all payment emails of this year and put them in a spreadsheet) | `mail-to-work` | findMail, readAttachment, spreadsheet | 🟡 |
| H3 | make tasks from the bug reports customers mailed | `mail-to-work` | findMail, readMessages, task.addTask, addComment | 🟡 |
| H4 | 프로젝트 메일 읽고 경과 보고서 문서로 써줘 (read the project emails and write a progress report document) | `mail-to-work` | findMail, readMessages, docs | 🟡 |
| H5 | 시트에 있는 숫자로 이 메일에 답장해줘 (answer this email with the numbers from the spreadsheet) | `mail-to-work` | readMessages, spreadsheet, prepareDraft | 🟡 |
| H6 | 지원자 메일을 표로 만들고 이력서는 폴더에 모아줘 (make a table of applicants from their emails and save their resumes in a folder) | `mail-to-work` | findMail, readMessages, readAttachment, spreadsheet | 🟡 |
| H7 | 담당자별로 남은 할 일을 각자에게 메일로 보내줘 (email each person their open tasks) | `mail-to-work` | task, prepareDraft per person, sendDraft | 🟡 |
| H8 | 계약서 메일 오면 알려주고 할 일도 만들어줘 (tell me when the contract email arrives and make a task) | `mail-to-work` | findNewMail at intervals, task.addTask | 🟡 |
| H9 | 청구서 금액 합계 내서 회계사한테 메일로 보내줘 (add up the invoice amounts from emails and mail the total to the accountant) | `mail-to-work` | findMail, readAttachment, prepareDraft attachments | 🟡 |
| H10 | 답장 안 온 견적 요청 찾아서 업체별로 재촉 메일 써줘 (find quote requests without an answer and write a reminder email for each supplier) | `mail-digest` | listWaiting others, readMessages, prepareDraft reply | 🟡 |
| H11 | 메일로 온 회의 요청 전부 모아서 언제가 비는지 정리해줘 (collect the meeting requests from my emails and see when I am free) | `mail-to-work` | findMail, readMessages, readAttachment ics | 🟡 |
| H12 | 고객 문의 메일을 유형별로 나눠서 표로 만들고 답장 초안까지 써줘 (sort customer inquiry emails by type into a table and draft the replies) | `mail-to-work` | findMail, readMessages, spreadsheet, prepareDraft | 🟡 |
| H13 | 구독 서비스 결제 메일 모아서 한 달에 얼마 나가는지 알려줘 (collect subscription payment emails and tell me the monthly cost) | `mail-to-work` | findMail, readMessages, readAttachment | ✅ |
| H14 | 여행 예약 메일 모아서 일정표 만들어줘 (make an itinerary from my travel booking emails) | `mail-to-work` | findMail, readMessages, docs | 🟡 |
| H15 | 메일에서 연락처 뽑아서 명단 만들어줘 (extract contacts from emails into a list) | `mail-to-work` | findMail, readMessages, spreadsheet | 🟡 |
| H16 | 이 메일 대화 내용으로 회의록 만들고 참석자들한테 보내줘 (write meeting minutes from this email conversation and send them to the participants) | `mail-to-work` | readMessages threadId, docs, prepareDraft | 🟡 |
| H17 | 서버 경고 메일 모아서 언제 자주 나는지 분석해줘 (collect server alert emails and analyze when they happen) | `mail-to-work` | findMail pages, listSenders | ✅ |
| H18 | 뉴스레터 최근 다섯 개 읽고 핵심만 정리한 다음 원본은 보관해줘 (read the last five newsletters, summarize them and archive the originals) | `mail-digest` | findMail, readMessages, tidyMail | 🟡 |
| H19 | 거래처가 계좌 바뀌었다는데 진짜인지 보고 답장 초안 써줘 (a supplier emailed new bank details, check whether it is genuine and draft a reply) | `mail-trouble` | readMessages includeLinks, findMail, prepareDraft | 🟡 |
| H20 | 메일에 첨부된 CSV를 시트에 넣고 합계 메일로 답장해줘 (put the CSV attached to the email into a spreadsheet and reply with the total) | `mail-to-work` | readAttachment text, spreadsheet, prepareDraft reply | 🟡 |
| H21 | 지난 분기 고객사별 메일 주고받은 횟수를 표로 만들어줘 (make a table of how many emails I exchanged with each customer last quarter) | `mail-to-work` | findMail, getSender, spreadsheet | 🟡 |
| H22 | 환불 요청 메일 찾아서 처리 안 된 것만 할 일로 올려줘 (find refund request emails and make tasks for the unhandled ones) | `mail-to-work` | findMail, listWaiting, readMessages, task | 🟡 |
| H23 | 코드 받아서 로그인하고 청구서 내려받아 회계 메일로 보내줘 (get the login code from email, download the invoice and email it to accounting) | `mail-to-work` | browser, findNewMail, prepareDraft files | ⏳ |
| H24 | 매일 아침 중요한 메일만 요약해서 알려줘 (summarize the important emails every morning) | `mail-digest` | findMail after, readMessages, run by a schedule outside | 🟡 |
| H25 | 두 계정에 흩어진 이 고객 메일을 시간 순서로 정리해줘 (put the emails with this customer from both accounts in order of time) | `mail-digest` | findMail, readMessages | ✅ |
| H26 | 보낸 견적 중에 답 없는 것과 가격을 표로 만들어줘 (make a table of the quotes I sent that got no answer, with the prices) | `mail-to-work` | listWaiting others, readAttachment, spreadsheet | 🟡 |
| H27 | 이 메일 내용이 맞는지 계약서 첨부랑 비교해줘 (check this email against the attached contract) | `mail-attachments` | readMessages, readAttachment | ✅ |
| H28 | 신규 가입 메일 확인하고 환영 메일 초안 만들어줘 (check new sign-up emails and draft a welcome email) | `mail-to-work` | findMail, readMessages, prepareDraft | 🟡 |

## Can an agent find the skill?

`rprp discover skill` was asked with the English wording of each request, beside all other installed Applets
(2026-12-28): the skill named above came first for 91 of the first 109 and among the first three for 103. Every mail skill
ends with a table of the others, so an agent that opens the neighbouring one still gets there.
